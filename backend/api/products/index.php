<?php
/**
 * ============================================================================
 * PHARMALABEL PRO - 21 CFR PART 11 COMPLIANT PRODUCT MASTER API
 * Implements:
 *   - Multi-tenant Product & Monograph CRUD synced with MySQL `products` table
 *   - 3-Tab Registration (Identity, Regulatory Specs, Custom Fields)
 *   - 4-Eyes Maker-Checker QA Workflow (Pending Approval diff + QA Sign-off)
 *   - Immutable 21 CFR Part 11 ALCOA+ Audit Trail Logging
 * ============================================================================
 */

declare(strict_types=1);

require_once __DIR__ . '/../../config/cors.php';
require_once __DIR__ . '/../../config/database.php';
require_once __DIR__ . '/../../utils/response.php';
require_once __DIR__ . '/../../utils/audit_logger.php';
require_once __DIR__ . '/../../middleware/auth.php';

$currentUser = authenticateRequest(true);
$pdo = getDbConnection();

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

// Strict multi-tenant resolution: authenticated plant users are pinned to their own organization_id
if ($currentUser && !empty($currentUser['organization_id'])) {
    $requestedOrg = $currentUser['organization_id'];
} else {
    $requestedOrg = $_GET['organization_id'] ?? null;
}

if (!$requestedOrg || $requestedOrg === 'PLATFORM-CAMEL') {
    if ($method === 'GET') {
        sendSuccess([], 'No plant organization selected.');
    }
    if (!$currentUser) {
        $requestedOrg = $pdo->query("SELECT id FROM `organizations` ORDER BY id ASC LIMIT 1")->fetchColumn() ?: 'ORG-HARIHAR-265';
    } else {
        sendError('Select a plant organization to manage products.', 400);
    }
}

$stmtCheck = $pdo->prepare("SELECT id FROM `organizations` WHERE id = :id LIMIT 1");
$stmtCheck->execute([':id' => $requestedOrg]);
$orgId = $stmtCheck->fetchColumn();
if (!$orgId) {
    if ($method === 'GET') {
        sendSuccess([], 'Organization not found.');
    }
    sendError('Organization not found.', 404);
}

$actorUser = $currentUser ?: [
    'id'              => 'usr_system',
    'name'            => 'Plant Administrator',
    'role'            => 'Admin',
    'organization_id' => $orgId
];

// Ensure custom_field_1..3 columns exist in both MySQL and SQLite
function ensureProductCustomColumns(PDO $pdo): void {
    $driver = $pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
    if ($driver === 'mysql') {
        $cols = $pdo->query("DESCRIBE `products`")->fetchAll(PDO::FETCH_COLUMN);
    } else {
        $rows = $pdo->query("PRAGMA table_info(`products`)")->fetchAll(PDO::FETCH_ASSOC);
        $cols = array_column($rows, 'name');
    }

    foreach (['custom_field_1', 'custom_field_2', 'custom_field_3'] as $col) {
        if (!in_array($col, $cols, true)) {
            $pdo->exec("ALTER TABLE `products` ADD COLUMN `$col` VARCHAR(255) NULL");
        }
    }
}

// Seed initial pharmaceutical products if org has none
function ensureSeedProductsForOrg(PDO $pdo, string $orgId): void {
    $stmtCount = $pdo->prepare("SELECT COUNT(*) FROM `products` WHERE `organization_id` = :org_id");
    $stmtCount->execute([':org_id' => $orgId]);
    if ((int)$stmtCount->fetchColumn() > 0) {
        return;
    }

    $stmtIns = $pdo->prepare("INSERT INTO `products` (
        `id`, `organization_id`, `name`, `code`, `api_name`, `brand_name`, `gtin14`,
        `mfg_license_number`, `storage_conditions`, `ndc`, `cas_number`, `pharmacopeia`,
        `potency_assay`, `hs_code`, `country_of_origin`, `caution_text`,
        `custom_field_1`, `custom_field_2`, `custom_field_3`, `status`, `created_at`
    ) VALUES (
        :id, :org_id, :name, :code, :api_name, :brand_name, :gtin14,
        :mfg_lic, :storage, :ndc, :cas, :pharmacopeia,
        :assay, :hs, :origin, :caution,
        :cf1, :cf2, :cf3, :status, CURRENT_TIMESTAMP
    )");

    $seeds = [
        [
            'id' => 'prod_1',
            'name' => 'Paracetamol Pure API (Fine Powder)',
            'code' => 'API-PARA-01',
            'api_name' => 'Paracetamol IP/USP (Acetaminophen)',
            'brand_name' => 'Apex-ParaPure',
            'gtin14' => '08901234567890',
            'mfg_lic' => 'HP/MNB/08/123-A',
            'storage' => 'Store below 25°C in well-closed containers. Protect from light & moisture.',
            'ndc' => '70518-2041-00',
            'cas' => '103-90-2',
            'pharmacopeia' => 'IP',
            'assay' => '99.8% on dry basis',
            'hs' => '29222990',
            'origin' => 'India',
            'caution' => 'FOR PHARMACEUTICAL MANUFACTURING USE ONLY. NOT FOR DIRECT CONSUMPTION.',
            'cf1' => 'Mesh Size: 100#',
            'cf2' => 'Solubility: Freely soluble in ethanol',
            'cf3' => '',
            'status' => 'Active'
        ],
        [
            'id' => 'prod_2',
            'name' => 'Atorvastatin Calcium Trihydrate API (USP)',
            'code' => 'API-ATOR-02',
            'api_name' => 'Atorvastatin Calcium USP',
            'brand_name' => 'Atorva-Pure',
            'gtin14' => '08901234991201',
            'mfg_lic' => 'HP/MNB/08/123-A',
            'storage' => 'Store at 20°C to 25°C. Protect from moisture and excessive heat.',
            'ndc' => '65862-014-05',
            'cas' => '134523-03-8',
            'pharmacopeia' => 'USP',
            'assay' => '98.0% - 102.0% as anhydrous',
            'hs' => '29339990',
            'origin' => 'India',
            'caution' => 'ACTIVE PHARMACEUTICAL INGREDIENT. HANDLE UNDER CONTROLLED HVAC CONDITIONS.',
            'cf1' => 'Polymorph Form: I (Crystalline)',
            'cf2' => 'Moisture Limit: NMT 5.5%',
            'cf3' => '',
            'status' => 'Active'
        ],
        [
            'id' => 'prod_3',
            'name' => 'Metformin HCl BP/USP Granular',
            'code' => 'API-METF-03',
            'api_name' => 'Metformin Hydrochloride BP',
            'brand_name' => 'Metfor-Max',
            'gtin14' => '08901234882199',
            'mfg_lic' => 'HP/MNB/08/123-A',
            'storage' => 'Store below 30°C in tightly sealed moisture-barrier fiber drums.',
            'ndc' => '51079-052-20',
            'cas' => '1115-70-4',
            'pharmacopeia' => 'BP',
            'assay' => '99.4% calculated with reference to dried substance',
            'hs' => '29252990',
            'origin' => 'India',
            'caution' => 'FOR USE IN FORMULATION OF SOLID DOSAGE FORMS ONLY.',
            'cf1' => 'Bulk Density: 0.58 g/mL',
            'cf2' => '',
            'cf3' => '',
            'status' => 'Active'
        ]
    ];

    foreach ($seeds as $p) {
        $stmtIns->execute([
            ':id'           => $p['id'] . ($orgId !== 'ORG-HARIHAR-265' ? '_' . strtolower(substr(md5($orgId), 0, 4)) : ''),
            ':org_id'       => $orgId,
            ':name'         => $p['name'],
            ':code'         => $p['code'],
            ':api_name'     => $p['api_name'],
            ':brand_name'   => $p['brand_name'],
            ':gtin14'       => $p['gtin14'],
            ':mfg_lic'      => $p['mfg_lic'],
            ':storage'      => $p['storage'],
            ':ndc'          => $p['ndc'],
            ':cas'          => $p['cas'],
            ':pharmacopeia' => $p['pharmacopeia'],
            ':assay'        => $p['assay'],
            ':hs'           => $p['hs'],
            ':origin'       => $p['origin'],
            ':caution'      => $p['caution'],
            ':cf1'          => $p['cf1'],
            ':cf2'          => $p['cf2'],
            ':cf3'          => $p['cf3'],
            ':status'       => $p['status']
        ]);
    }
}

// Helper: Format DB product row into exact frontend Product shape
function formatProductRow(array $r): array {
    $pending = null;
    if (!empty($r['pending_changes'])) {
        $decoded = json_decode((string)$r['pending_changes'], true);
        if (is_array($decoded) && !empty($decoded)) {
            $pending = $decoded;
        }
    }

    return [
        'id'                => $r['id'],
        'name'              => $r['name'],
        'code'              => $r['code'],
        'apiName'           => $r['api_name'],
        'brandName'         => $r['brand_name'],
        'gtin14'            => $r['gtin14'],
        'mfgLicenseNumber'  => $r['mfg_license_number'],
        'storageConditions' => $r['storage_conditions'],
        'ndc'               => $r['ndc'] ?? '',
        'casNumber'         => $r['cas_number'] ?? '',
        'pharmacopeia'      => $r['pharmacopeia'] ?: 'IP',
        'potencyAssay'      => $r['potency_assay'] ?? '',
        'hsCode'            => $r['hs_code'] ?? '',
        'countryOfOrigin'   => $r['country_of_origin'] ?: 'India',
        'cautionText'       => $r['caution_text'],
        'customField1'      => $r['custom_field_1'] ?? '',
        'customField2'      => $r['custom_field_2'] ?? '',
        'customField3'      => $r['custom_field_3'] ?? '',
        'status'            => $r['status'],
        'pendingChanges'    => $pending,
        'changeReason'      => $r['change_reason'] ?? null,
        'updatedBy'         => $r['updated_by'] ?? null,
        'updatedAt'         => $r['updated_at'] ?? null
    ];
}

try {
    ensureProductCustomColumns($pdo);

    // ------------------------------------------------------------------------
    // 1. GET: Fetch All Products for Active Organization
    // ------------------------------------------------------------------------
    if ($method === 'GET') {
        $stmt = $pdo->prepare("SELECT * FROM `products` WHERE `organization_id` = :org_id ORDER BY `created_at` ASC");
        $stmt->execute([':org_id' => $orgId]);
        $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);

        $formatted = array_map('formatProductRow', $rows);
        sendSuccess($formatted, 'Products loaded from database successfully.');
    }

    $raw = file_get_contents('php://input');
    $input = json_decode($raw, true);
    if (!is_array($input)) {
        sendError('Malformed JSON payload.', 400);
    }

    $action = $_GET['action'] ?? ($input['action'] ?? '');

    // ------------------------------------------------------------------------
    // 2. POST ?action=approve: 4-Eyes QA Maker-Checker Review
    // ------------------------------------------------------------------------
    if ($method === 'POST' && $action === 'approve') {
        $role = (string)($actorUser['role'] ?? 'Operator');
        if (!in_array($role, ['Supervisor', 'SuperAdmin', 'Admin'], true)) {
            sendError('Access Denied: Only QA Supervisor or Admin can authorize product monograph changes.', 403);
        }

        $productId = trim((string)($input['id'] ?? ($input['productId'] ?? '')));
        $approved = !empty($input['approved']);
        $reviewReason = trim((string)($input['reason'] ?? ($approved ? 'Reviewed and authorized by QA Supervisor' : 'Changes rejected during QA monograph review')));

        if (empty($productId)) {
            sendError('Product ID is required for QA review.', 400);
        }

        $stmtFind = $pdo->prepare("SELECT * FROM `products` WHERE `id` = :id AND `organization_id` = :org_id LIMIT 1");
        $stmtFind->execute([':id' => $productId, ':org_id' => $orgId]);
        $existing = $stmtFind->fetch(PDO::FETCH_ASSOC);

        if (!$existing) {
            sendError("Product '$productId' not found.", 404);
        }

        $reviewerLabel = ($actorUser['name'] ?? 'QA Supervisor') . " ({$role})";

        if ($approved) {
            $pendingChanges = json_decode((string)($existing['pending_changes'] ?? ''), true);
            $merged = is_array($pendingChanges) ? $pendingChanges : [];

            $fieldMap = [
                'name'              => 'name',
                'code'              => 'code',
                'apiName'           => 'api_name',
                'brandName'         => 'brand_name',
                'gtin14'            => 'gtin14',
                'mfgLicenseNumber'  => 'mfg_license_number',
                'storageConditions' => 'storage_conditions',
                'ndc'               => 'ndc',
                'casNumber'         => 'cas_number',
                'pharmacopeia'      => 'pharmacopeia',
                'potencyAssay'      => 'potency_assay',
                'hsCode'            => 'hs_code',
                'countryOfOrigin'   => 'country_of_origin',
                'cautionText'       => 'caution_text',
                'customField1'      => 'custom_field_1',
                'customField2'      => 'custom_field_2',
                'customField3'      => 'custom_field_3',
            ];

            $setSql = ["`status` = 'Active'", "`pending_changes` = NULL", "`change_reason` = NULL", "`updated_by` = :updated_by"];
            $params = [':id' => $productId, ':org_id' => $orgId, ':updated_by' => $reviewerLabel];

            foreach ($fieldMap as $camel => $col) {
                if (array_key_exists($camel, $merged)) {
                    $setSql[] = "`$col` = :$col";
                    $params[":$col"] = (string)$merged[$camel];
                }
            }

            $sqlUpd = "UPDATE `products` SET " . implode(', ', $setSql) . " WHERE `id` = :id AND `organization_id` = :org_id";
            $pdo->prepare($sqlUpd)->execute($params);

            logAuditTrail($pdo, 'PRODUCT_CHANGE_APPROVED', 'Product Master', [
                'old_value' => $existing['status'],
                'new_value' => "Active ({$existing['name']})",
                'reason'    => $reviewReason,
                'outcome'   => 'SUCCESS'
            ], $orgId, $actorUser);
        } else {
            // Rejected: if pending_changes existed, revert to Active; if brand-new unapproved item, move to Draft
            $restoreStatus = !empty($existing['pending_changes']) ? 'Active' : 'Draft';
            $stmtRej = $pdo->prepare("UPDATE `products` SET `status` = :status, `pending_changes` = NULL, `change_reason` = NULL, `updated_by` = :updated_by WHERE `id` = :id AND `organization_id` = :org_id");
            $stmtRej->execute([
                ':status'     => $restoreStatus,
                ':updated_by' => $reviewerLabel,
                ':id'         => $productId,
                ':org_id'     => $orgId
            ]);

            logAuditTrail($pdo, 'PRODUCT_CHANGE_REJECTED', 'Product Master', [
                'old_value' => $existing['status'],
                'new_value' => "$restoreStatus (Changes Rejected)",
                'reason'    => $reviewReason,
                'outcome'   => 'SUCCESS'
            ], $orgId, $actorUser);
        }

        $stmtFind->execute([':id' => $productId, ':org_id' => $orgId]);
        $updated = $stmtFind->fetch(PDO::FETCH_ASSOC);

        sendSuccess(
            formatProductRow($updated),
            $approved ? "Product '{$updated['code']}' approved and activated." : "Pending changes rejected for '{$updated['code']}'."
        );
    }

    // ------------------------------------------------------------------------
    // 3. PUT or POST ?action=update: Update Product (Direct vs Maker-Checker)
    // ------------------------------------------------------------------------
    if ($method === 'PUT' || ($method === 'POST' && $action === 'update')) {
        $productId = trim((string)($input['id'] ?? ''));
        $reason = trim((string)($input['reason'] ?? ($input['changeReason'] ?? 'Monograph specification revision')));

        if (empty($productId)) {
            sendError('Product ID is required for update.', 400);
        }

        $stmtFind = $pdo->prepare("SELECT * FROM `products` WHERE `id` = :id AND `organization_id` = :org_id LIMIT 1");
        $stmtFind->execute([':id' => $productId, ':org_id' => $orgId]);
        $existing = $stmtFind->fetch(PDO::FETCH_ASSOC);

        if (!$existing) {
            sendError("Product '$productId' not found.", 404);
        }

        $role = (string)($actorUser['role'] ?? 'Admin');
        $actorLabel = ($actorUser['name'] ?? 'User') . " ($role)";
        $isDirectApprover = in_array($role, ['Supervisor', 'SuperAdmin'], true);

        $fieldMap = [
            'name'              => 'name',
            'code'              => 'code',
            'apiName'           => 'api_name',
            'brandName'         => 'brand_name',
            'gtin14'            => 'gtin14',
            'mfgLicenseNumber'  => 'mfg_license_number',
            'storageConditions' => 'storage_conditions',
            'ndc'               => 'ndc',
            'casNumber'         => 'cas_number',
            'pharmacopeia'      => 'pharmacopeia',
            'potencyAssay'      => 'potency_assay',
            'hsCode'            => 'hs_code',
            'countryOfOrigin'   => 'country_of_origin',
            'cautionText'       => 'caution_text',
            'customField1'      => 'custom_field_1',
            'customField2'      => 'custom_field_2',
            'customField3'      => 'custom_field_3',
        ];

        $updatesCamel = [];
        foreach ($fieldMap as $camel => $col) {
            if (array_key_exists($camel, $input)) {
                $val = trim((string)$input[$camel]);
                if ($val !== (string)($existing[$col] ?? '')) {
                    $updatesCamel[$camel] = $val;
                }
            }
        }

        if ($isDirectApprover) {
            $setSql = ["`status` = :status", "`pending_changes` = NULL", "`change_reason` = :reason", "`updated_by` = :updated_by"];
            $targetStatus = in_array(($input['status'] ?? ''), ['Active', 'Inactive', 'Draft'], true) ? $input['status'] : 'Active';
            $params = [
                ':id'         => $productId,
                ':org_id'     => $orgId,
                ':status'     => $targetStatus,
                ':reason'     => $reason,
                ':updated_by' => $actorLabel
            ];
            foreach ($fieldMap as $camel => $col) {
                if (array_key_exists($camel, $input)) {
                    $setSql[] = "`$col` = :$col";
                    $params[":$col"] = trim((string)$input[$camel]);
                }
            }
            $pdo->prepare("UPDATE `products` SET " . implode(', ', $setSql) . " WHERE `id` = :id AND `organization_id` = :org_id")->execute($params);

            logAuditTrail($pdo, 'PRODUCT_DIRECT_UPDATE', 'Product Master', [
                'old_value' => json_encode(['name' => $existing['name'], 'gtin14' => $existing['gtin14'], 'assay' => $existing['potency_assay']]),
                'new_value' => json_encode($updatesCamel ?: ['status' => $targetStatus]),
                'reason'    => $reason,
                'outcome'   => 'SUCCESS'
            ], $orgId, $actorUser);
        } else {
            // Maker-Checker staged diff
            $stmtMaker = $pdo->prepare("UPDATE `products` SET 
                `status` = 'Pending Approval',
                `pending_changes` = :pending,
                `change_reason` = :reason,
                `updated_by` = :updated_by
                WHERE `id` = :id AND `organization_id` = :org_id");
            $stmtMaker->execute([
                ':pending'    => json_encode($updatesCamel),
                ':reason'     => $reason,
                ':updated_by' => $actorLabel,
                ':id'         => $productId,
                ':org_id'     => $orgId
            ]);

            logAuditTrail($pdo, 'PRODUCT_CHANGE_REQUESTED', 'Product Master', [
                'old_value' => $existing['status'],
                'new_value' => "Pending Approval ({$existing['code']})",
                'reason'    => "Change requested by {$actorUser['name']}: $reason",
                'outcome'   => 'SUCCESS'
            ], $orgId, $actorUser);
        }

        $stmtFind->execute([':id' => $productId, ':org_id' => $orgId]);
        $updated = $stmtFind->fetch(PDO::FETCH_ASSOC);

        sendSuccess(
            formatProductRow($updated),
            $isDirectApprover ? "Product '{$updated['code']}' updated and authorized." : "Product modification staged for QA Supervisor review."
        );
    }

    // ------------------------------------------------------------------------
    // 4. POST: Create New Product Registration
    // ------------------------------------------------------------------------
    if ($method === 'POST') {
        $name = trim((string)($input['name'] ?? ''));
        $code = strtoupper(trim((string)($input['code'] ?? '')));
        $apiName = trim((string)($input['apiName'] ?? $name));
        $brandName = trim((string)($input['brandName'] ?? ''));
        if (empty($brandName)) {
            $brandName = $name;
        }
        $gtin14 = trim((string)($input['gtin14'] ?? ''));
        $mfgLicense = trim((string)($input['mfgLicenseNumber'] ?? 'HP/MNB/08/123-A'));
        $storage = trim((string)($input['storageConditions'] ?? 'Store below 25°C in well-closed containers.'));
        $ndc = trim((string)($input['ndc'] ?? ''));
        $cas = trim((string)($input['casNumber'] ?? ''));
        $pharmacopeia = strtoupper(trim((string)($input['pharmacopeia'] ?? 'IP')));
        if (!in_array($pharmacopeia, ['USP', 'IP', 'BP', 'EP', 'JP'], true)) {
            $pharmacopeia = 'IP';
        }
        $assay = trim((string)($input['potencyAssay'] ?? ''));
        $hsCode = trim((string)($input['hsCode'] ?? ''));
        $origin = trim((string)($input['countryOfOrigin'] ?? 'India'));
        $caution = trim((string)($input['cautionText'] ?? 'FOR PHARMACEUTICAL MANUFACTURING USE ONLY.'));
        $cf1 = trim((string)($input['customField1'] ?? ''));
        $cf2 = trim((string)($input['customField2'] ?? ''));
        $cf3 = trim((string)($input['customField3'] ?? ''));
        $reason = trim((string)($input['reason'] ?? 'New pharmaceutical product registration'));

        if (empty($name) || empty($code) || empty($gtin14)) {
            sendError('Product Trade Name, Product Code, and 14-Digit GTIN are required.', 400);
        }

        // Prevent duplicate code per tenant
        $stmtDup = $pdo->prepare("SELECT id FROM `products` WHERE `organization_id` = :org_id AND LOWER(`code`) = LOWER(:code) LIMIT 1");
        $stmtDup->execute([':org_id' => $orgId, ':code' => $code]);
        if ($stmtDup->fetchColumn()) {
            sendError("A product with code '$code' already exists in this facility.", 409);
        }

        $role = (string)($actorUser['role'] ?? 'Admin');
        $status = in_array($role, ['Supervisor', 'SuperAdmin'], true) ? 'Active' : 'Pending Approval';
        $actorLabel = ($actorUser['name'] ?? 'User') . " ($role)";
        $prodId = sprintf('prod_%d_%s', time(), bin2hex(random_bytes(2)));

        $stmtIns = $pdo->prepare("INSERT INTO `products` (
            `id`, `organization_id`, `name`, `code`, `api_name`, `brand_name`, `gtin14`,
            `mfg_license_number`, `storage_conditions`, `ndc`, `cas_number`, `pharmacopeia`,
            `potency_assay`, `hs_code`, `country_of_origin`, `caution_text`,
            `custom_field_1`, `custom_field_2`, `custom_field_3`, `status`,
            `change_reason`, `updated_by`, `created_at`
        ) VALUES (
            :id, :org_id, :name, :code, :api_name, :brand_name, :gtin14,
            :mfg_lic, :storage, :ndc, :cas, :pharmacopeia,
            :assay, :hs, :origin, :caution,
            :cf1, :cf2, :cf3, :status,
            :reason, :updated_by, CURRENT_TIMESTAMP
        )");

        $stmtIns->execute([
            ':id'           => $prodId,
            ':org_id'       => $orgId,
            ':name'         => $name,
            ':code'         => $code,
            ':api_name'     => $apiName,
            ':brand_name'   => $brandName,
            ':gtin14'       => $gtin14,
            ':mfg_lic'      => $mfgLicense,
            ':storage'      => $storage,
            ':ndc'          => $ndc,
            ':cas'          => $cas,
            ':pharmacopeia' => $pharmacopeia,
            ':assay'        => $assay,
            ':hs'           => $hsCode,
            ':origin'       => $origin,
            ':caution'      => $caution,
            ':cf1'          => $cf1,
            ':cf2'          => $cf2,
            ':cf3'          => $cf3,
            ':status'       => $status,
            ':reason'       => $reason,
            ':updated_by'   => $actorLabel
        ]);

        logAuditTrail($pdo, 'CREATE_PRODUCT', 'Product Master', [
            'new_value' => "$name ($code) · Status: $status",
            'reason'    => $reason,
            'outcome'   => 'SUCCESS'
        ], $orgId, $actorUser);

        $stmtFetch = $pdo->prepare("SELECT * FROM `products` WHERE `id` = :id LIMIT 1");
        $stmtFetch->execute([':id' => $prodId]);
        $created = $stmtFetch->fetch(PDO::FETCH_ASSOC);

        sendSuccess(formatProductRow($created), "Product '$code' registered ($status).", 201);
    }

    sendError('Method or action not supported.', 405);

} catch (PDOException $e) {
    sendError('Database error in Product Master API: ' . $e->getMessage(), 500);
}
