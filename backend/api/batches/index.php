<?php
/**
 * ============================================================================
 * PHARMALABEL PRO - 21 CFR PART 11 COMPLIANT BATCHES & DRUMS API
 * Implements:
 *   - 2-Tab Batch Management (Batch Info + Individual Drum Weights Grid)
 *   - Bulk Drum Weights Fill Tool ([Net] [Gross] [Fill All])
 *   - Atomic Transactions for Drum Matrix Allocation
 *   - QA Electronic Signature Authorization (Line Clearance & Release)
 * ============================================================================
 */

declare(strict_types=1);

require_once __DIR__ . '/../../config/cors.php';
require_once __DIR__ . '/../../config/database.php';
require_once __DIR__ . '/../../utils/response.php';
require_once __DIR__ . '/../../utils/audit_logger.php';
require_once __DIR__ . '/../../utils/activity_notifier.php';
require_once __DIR__ . '/../../middleware/auth.php';

$currentUser = authenticateRequest(true);
$pdo = getDbConnection();

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
ensureSsccColumnWidth($pdo);
ensureDrumWorkflowColumns($pdo);

// Strict multi-tenant resolution: authenticated plant users are pinned to their own organization_id
if ($currentUser && !empty($currentUser['organization_id'])) {
    $requestedOrg = $currentUser['organization_id'];
} else {
    $requestedOrg = $_GET['organization_id'] ?? null;
}

if (!$requestedOrg || $requestedOrg === 'PLATFORM-CAMEL') {
    if ($method === 'GET' && ($_GET['action'] ?? '') !== 'scan_sscc') {
        sendSuccess([], 'No plant organization selected.');
    }
    if (!$currentUser) {
        $requestedOrg = $pdo->query("SELECT id FROM `organizations` ORDER BY id ASC LIMIT 1")->fetchColumn() ?: 'ORG-HARIHAR-265';
    } else {
        sendError('Select a plant organization to perform batch operations.', 400);
    }
}

$stmtCheck = $pdo->prepare("SELECT id, gs1_company_prefix FROM `organizations` WHERE id = :id LIMIT 1");
$stmtCheck->execute([':id' => $requestedOrg]);
$orgRow = $stmtCheck->fetch(PDO::FETCH_ASSOC);
if (!$orgRow) {
    if ($method === 'GET' && ($_GET['action'] ?? '') !== 'scan_sscc') {
        sendSuccess([], 'Organization not found.');
    }
    sendError('Organization not found.', 404);
}
$orgId = $orgRow['id'];
$companyPrefix = $orgRow['gs1_company_prefix'] ?: '8901234';

// Helper: Ensure SSCC columns are wide enough for "(00)" + 18-digit SSCC (22+ chars)
function ensureSsccColumnWidth(PDO $pdo): void {
    if ($pdo->getAttribute(PDO::ATTR_DRIVER_NAME) === 'mysql') {
        $stmt = $pdo->query("SHOW COLUMNS FROM `drums` LIKE 'sscc'");
        $col = $stmt->fetch(PDO::FETCH_ASSOC);
        if ($col && stripos((string)$col['Type'], 'varchar(20)') !== false) {
            $pdo->exec("ALTER TABLE `drums` MODIFY COLUMN `sscc` VARCHAR(32) NULL");
            $pdo->exec("ALTER TABLE `label_snapshots` MODIFY COLUMN `sscc` VARCHAR(32) NOT NULL");
            $pdo->exec("ALTER TABLE `audit_logs` MODIFY COLUMN `sscc` VARCHAR(32) NULL");
        }
    }
}

// Helper: Ensure drum reprint/damage Maker-Checker workflow columns exist
function ensureDrumWorkflowColumns(PDO $pdo): void {
    $driver = $pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
    if ($driver === 'mysql') {
        $cols = $pdo->query("DESCRIBE `drums`")->fetchAll(PDO::FETCH_COLUMN);
    } else {
        $rows = $pdo->query("PRAGMA table_info(`drums`)")->fetchAll(PDO::FETCH_ASSOC);
        $cols = array_column($rows, 'name');
    }

    $needed = [
        'pending_request_type'   => 'VARCHAR(20) NULL',
        'pending_request_reason' => 'TEXT NULL',
        'pending_disposition'    => 'VARCHAR(255) NULL',
        'pending_requested_by'   => 'VARCHAR(120) NULL',
        'pending_requested_at'   => 'DATETIME NULL',
        'reprint_approved'       => 'TINYINT(1) NOT NULL DEFAULT 0',
        'reprint_approved_by'    => 'VARCHAR(120) NULL',
        'reprint_approved_at'    => 'DATETIME NULL'
    ];
    foreach ($needed as $colName => $def) {
        if (!in_array($colName, $cols, true)) {
            $pdo->exec("ALTER TABLE `drums` ADD COLUMN `$colName` $def");
        }
    }
}

// Helper: Calculate GS1 Mod-10 Check Digit for SSCC-18
function calculateGs1CheckDigit(string $digits17): int {
    $sum = 0;
    for ($i = 0; $i < 17; $i++) {
        $d = (int)$digits17[$i];
        $weight = ($i % 2 === 0) ? 3 : 1;
        $sum += $d * $weight;
    }
    $rem = $sum % 10;
    return ($rem === 0) ? 0 : 10 - $rem;
}

// Helper: Generate standard SSCC-18
function generateSscc(string $prefix, int $serial): string {
    $ext = '0';
    $prefixClean = preg_replace('/\D/', '', $prefix);
    if (strlen($prefixClean) < 6) {
        $prefixClean = str_pad($prefixClean, 7, '0', STR_PAD_RIGHT);
    }
    $serialLen = 17 - 1 - strlen($prefixClean);
    if ($serialLen < 1) {
        $prefixClean = substr($prefixClean, 0, 9);
        $serialLen = 17 - 1 - strlen($prefixClean);
    }
    $maxSerialVal = (int)(pow(10, $serialLen) - 1);
    $core17 = sprintf('%s%s%0' . $serialLen . 'd', $ext, $prefixClean, $serial % $maxSerialVal);
    $check = calculateGs1CheckDigit($core17);
    return '(00)' . $core17 . $check;
}

// Helper: Ensure reference products exist to satisfy fk_batch_product
function ensureSeedProducts(PDO $pdo, string $orgId): void {
    $stmtCount = $pdo->prepare("SELECT COUNT(*) FROM `products` WHERE `organization_id` = :org_id");
    $stmtCount->execute([':org_id' => $orgId]);
    if ((int)$stmtCount->fetchColumn() === 0) {
        $stmtIns = $pdo->prepare("INSERT INTO `products` 
            (`id`, `organization_id`, `name`, `code`, `api_name`, `brand_name`, `gtin14`, `mfg_license_number`, `storage_conditions`, `pharmacopeia`, `country_of_origin`, `caution_text`, `status`, `created_at`) 
            VALUES 
            (:id, :org_id, :name, :code, :api_name, :brand_name, :gtin14, :mfg_lic, :storage, :pharmacopeia, :origin, :caution, 'Active', NOW())");

        $seedProds = [
            [
                'id' => 'prod_1',
                'name' => 'Paracetamol Pure API (Fine Powder)',
                'code' => 'API-PARA-01',
                'api_name' => 'Paracetamol IP/USP (Acetaminophen)',
                'brand_name' => 'Apex-ParaPure',
                'gtin14' => '08901234567890',
                'mfg_lic' => 'HP/MNB/08/123-A',
                'storage' => 'Store below 25°C in well-closed containers. Protect from light & moisture.',
                'pharmacopeia' => 'IP',
                'origin' => 'India',
                'caution' => 'FOR PHARMACEUTICAL MANUFACTURING USE ONLY. NOT FOR DIRECT CONSUMPTION.'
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
                'pharmacopeia' => 'USP',
                'origin' => 'India',
                'caution' => 'ACTIVE PHARMACEUTICAL INGREDIENT. HANDLE UNDER CONTROLLED HVAC CONDITIONS.'
            ],
            [
                'id' => 'prod_3',
                'name' => 'Metformin HCl BP/USP Granular',
                'code' => 'API-METF-03',
                'api_name' => 'Metformin Hydrochloride BP',
                'brand_name' => 'Metfor-Max',
                'gtin14' => '08901234112233',
                'mfg_lic' => 'HP/MNB/08/123-A',
                'storage' => 'Store below 30°C in tightly sealed moisture-barrier fiber drums.',
                'pharmacopeia' => 'BP',
                'origin' => 'India',
                'caution' => 'FOR USE IN FORMULATION OF SOLID DOSAGE FORMS ONLY.'
            ]
        ];

        foreach ($seedProds as $p) {
            $stmtIns->execute([
                ':id'           => $p['id'],
                ':org_id'       => $orgId,
                ':name'         => $p['name'],
                ':code'         => $p['code'],
                ':api_name'     => $p['api_name'],
                ':brand_name'   => $p['brand_name'],
                ':gtin14'       => $p['gtin14'],
                ':mfg_lic'      => $p['mfg_lic'],
                ':storage'      => $p['storage'],
                ':pharmacopeia' => $p['pharmacopeia'],
                ':origin'       => $p['origin'],
                ':caution'      => $p['caution']
            ]);
        }
    }
}

// ----------------------------------------------------------------------------
// GET: Fetch All Batches with Drums for Organization
// ----------------------------------------------------------------------------
if ($method === 'GET') {
    $getAction = $_GET['action'] ?? '';
    if ($getAction === 'scan_sscc') {
        $rawSscc = trim((string)($_GET['sscc'] ?? ''));
        $digitsOnly = preg_replace('/\D/', '', $rawSscc);
        // Handle optional (00) AI prefix (20 digits -> strip leading 00 to get 18-digit SSCC)
        if (strlen($digitsOnly) === 20 && substr($digitsOnly, 0, 2) === '00') {
            $digitsOnly = substr($digitsOnly, 2);
        }
        if (strlen($digitsOnly) < 18) {
            sendError('Invalid barcode length. Scan or enter an 18-digit GS1 SSCC-18 code (with or without AI 00 prefix).', 400);
        }

        $core17 = substr($digitsOnly, 0, 17);
        $expectedCheck = calculateGs1CheckDigit($core17);
        $enteredCheck = (int)substr($digitsOnly, 17, 1);
        $checksumValid = ($expectedCheck === $enteredCheck);

        // Search matching drum in organization
        $stmtScan = $pdo->prepare("
            SELECT d.*, b.batch_number, b.product_id, b.product_name, b.total_drums,
                   b.mfg_date, b.expiry_date, b.retest_date, b.status AS batch_status, b.authorized_by
            FROM `drums` d
            INNER JOIN `batches` b ON d.batch_id = b.id
            WHERE d.organization_id = :org_id
              AND (d.sscc = :raw_sscc OR d.sscc = :fmt_sscc OR REPLACE(REPLACE(REPLACE(COALESCE(d.sscc,''), '(00)', ''), ' ', ''), '-', '') = :digits)
            LIMIT 1
        ");
        $stmtScan->execute([
            ':org_id'   => $orgId,
            ':raw_sscc' => $rawSscc,
            ':fmt_sscc' => '(00)' . $digitsOnly,
            ':digits'   => $digitsOnly
        ]);
        $match = $stmtScan->fetch(PDO::FETCH_ASSOC);

        if (!$match) {
            sendSuccess([
                'found'          => false,
                'checksumValid'  => $checksumValid,
                'sscc18'         => $digitsOnly,
                'expectedCheck'  => $expectedCheck,
                'enteredCheck'   => $enteredCheck,
                'drum'           => null
            ], $checksumValid ? 'Check digit valid, but no drum matching this SSCC exists in facility records.' : 'Invalid GS1 Mod-10 check digit and no matching drum found.');
        }

        sendSuccess([
            'found'         => true,
            'checksumValid' => $checksumValid,
            'sscc18'        => $digitsOnly,
            'expectedCheck' => $expectedCheck,
            'enteredCheck'  => $enteredCheck,
            'drum'          => [
                'batchNumber'        => $match['batch_number'],
                'productId'          => $match['product_id'],
                'productName'        => $match['product_name'],
                'drumNumber'         => (int)$match['drum_number'],
                'totalDrums'         => (int)$match['total_drums'],
                'netWeight'          => (float)$match['net_weight'],
                'grossWeight'        => (float)$match['gross_weight'],
                'tareWeight'         => (float)$match['tare_weight'],
                'sscc'               => $match['sscc'],
                'status'             => $match['status'],
                'batchStatus'        => $match['batch_status'],
                'mfgDate'            => $match['mfg_date'],
                'expiryDate'         => $match['expiry_date'],
                'authorizedBy'       => $match['authorized_by'],
                'labelGeneratedAt'   => $match['label_generated_at'],
                'reprintCount'       => (int)($match['reprint_count'] ?? 0)
            ]
        ], 'Barcode verified against serialized manufacturing records.');
    }

    try {
        $stmtBatches = $pdo->prepare("SELECT * FROM `batches` WHERE `organization_id` = :org_id ORDER BY `created_at` DESC");
        $stmtBatches->execute([':org_id' => $orgId]);
        $batchRows = $stmtBatches->fetchAll(PDO::FETCH_ASSOC);

        if (empty($batchRows)) {
            sendSuccess([], 'No batches found for this organization.');
        }

        // Fetch drums for all batches in a single fast indexed query
        $stmtAllDrums = $pdo->prepare("SELECT * FROM `drums` WHERE `organization_id` = :org_id ORDER BY `drum_number` ASC");
        $stmtAllDrums->execute([':org_id' => $orgId]);
        $allDrums = $stmtAllDrums->fetchAll(PDO::FETCH_ASSOC);

        // Group drums by batch_id
        $drumsByBatch = [];
        foreach ($allDrums as $drum) {
            $bId = $drum['batch_id'];
            if (!isset($drumsByBatch[$bId])) {
                $drumsByBatch[$bId] = [];
            }
            $drumsByBatch[$bId][] = [
                'drumNumber'         => (int)$drum['drum_number'],
                'netWeight'          => (float)$drum['net_weight'],
                'grossWeight'        => (float)$drum['gross_weight'],
                'tareWeight'         => (float)$drum['tare_weight'],
                'sscc'               => $drum['sscc'] ?? null,
                'status'             => $drum['status'],
                'labelGeneratedAt'   => $drum['label_generated_at'] ?? null,
                'reprintCount'       => (int)($drum['reprint_count'] ?? 0),
                'damagedReason'        => $drum['damaged_reason'] ?? null,
                'damagedAt'            => $drum['damaged_at'] ?? null,
                'damagedDisposition'   => $drum['damaged_disposition'] ?? null,
                'pendingRequestType'   => $drum['pending_request_type'] ?? null,
                'pendingRequestReason' => $drum['pending_request_reason'] ?? null,
                'pendingDisposition'   => $drum['pending_disposition'] ?? null,
                'pendingRequestedBy'   => $drum['pending_requested_by'] ?? null,
                'pendingRequestedAt'   => $drum['pending_requested_at'] ?? null,
                'reprintApproved'      => !empty($drum['reprint_approved']),
                'reprintApprovedBy'    => $drum['reprint_approved_by'] ?? null,
                'reprintApprovedAt'    => $drum['reprint_approved_at'] ?? null
            ];
        }

        // Format final response array matching Batch interface
        $formattedBatches = [];
        foreach ($batchRows as $b) {
            $bId = $b['id'];
            $formattedBatches[] = [
                'id'               => $bId,
                'batchNumber'      => $b['batch_number'],
                'productId'        => $b['product_id'],
                'productName'      => $b['product_name'],
                'batchSizeKg'      => (float)$b['batch_size_kg'],
                'totalDrums'       => (int)$b['total_drums'],
                'defaultNetWeight' => (float)$b['default_net_weight'],
                'mfgDate'          => $b['mfg_date'],
                'expiryDate'       => $b['expiry_date'],
                'retestDate'       => $b['retest_date'],
                'status'           => $b['status'],
                'authorizedBy'     => $b['authorized_by'],
                'authorizedAt'     => $b['authorized_at'],
                'createdAt'        => $b['created_at'],
                'createdBy'        => $b['created_by'],
                'drums'            => $drumsByBatch[$bId] ?? []
            ];
        }

        sendSuccess($formattedBatches, 'Batches retrieved successfully.');
    } catch (PDOException $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        sendError('Database error fetching batches: ' . $e->getMessage(), 500);
    }
}

// Only POST requests for write operations
if ($method !== 'POST') {
    sendError('Method not allowed.', 405);
}

// ----------------------------------------------------------------------------
// POST Handler (create, update_batch, update_drums, authorize, complete)
// ----------------------------------------------------------------------------
$raw = file_get_contents('php://input');
$input = json_decode($raw, true) ?? [];
$action = $_GET['action'] ?? ($input['action'] ?? 'create');

try {
    // ------------------------------------------------------------------------
    // ACTION: Create Batch (2-Tab Modal Submission)
    // ------------------------------------------------------------------------
    if ($action === 'create') {
        $batchNumber = trim((string)($input['batchNumber'] ?? ($input['batch_number'] ?? '')));
        $productId   = trim((string)($input['productId'] ?? ($input['product_id'] ?? '')));
        $productName = trim((string)($input['productName'] ?? ($input['product_name'] ?? '')));
        $batchSizeKg = (float)($input['batchSizeKg'] ?? ($input['batch_size_kg'] ?? 0));
        $totalDrums  = (int)($input['totalDrums'] ?? ($input['total_drums'] ?? 0));
        $defaultNet  = (float)($input['defaultNetWeight'] ?? ($input['default_net_weight'] ?? 25.0));
        $mfgDate     = trim((string)($input['mfgDate'] ?? ($input['mfg_date'] ?? '')));
        $expiryDate  = trim((string)($input['expiryDate'] ?? ($input['expiry_date'] ?? '')));
        $rawRetest   = $input['retestDate'] ?? ($input['retest_date'] ?? null);
        $retestDate  = !empty($rawRetest) ? trim((string)$rawRetest) : null;
        $status      = $input['status'] ?? 'Pending';

        if (empty($batchNumber) || empty($productId) || $totalDrums <= 0 || $batchSizeKg <= 0) {
            sendError('Batch Number, Product, Total Drums, and Batch Size are required.', 400);
        }

        // Check for duplicate batch number in organization
        $stmtDup = $pdo->prepare("SELECT id FROM `batches` WHERE `organization_id` = :org_id AND LOWER(`batch_number`) = LOWER(:num) LIMIT 1");
        $stmtDup->execute([':org_id' => $orgId, ':num' => $batchNumber]);
        if ($stmtDup->fetch()) {
            sendError("Batch number '$batchNumber' already exists for this organization.", 409);
        }

        $batchId = 'batch_' . time() . '_' . substr(md5($batchNumber), 0, 4);
        $creatorName = ($currentUser['name'] ?? 'Admin') . " ({$currentUser['role']})";

        // Drums array passed from Tab 2, or generated defaults
        $drumList = $input['drums'] ?? [];
        if (!is_array($drumList) || count($drumList) === 0) {
            $drumList = [];
            for ($d = 1; $d <= $totalDrums; $d++) {
                $drumList[] = [
                    'drumNumber'  => $d,
                    'netWeight'   => $defaultNet,
                    'grossWeight' => round($defaultNet + 2.20, 2),
                    'tareWeight'  => 2.20
                ];
            }
        }

        $pdo->beginTransaction();

        $stmtInsBatch = $pdo->prepare("INSERT INTO `batches` 
            (`id`, `organization_id`, `batch_number`, `product_id`, `product_name`, `batch_size_kg`, `total_drums`, `default_net_weight`, `mfg_date`, `expiry_date`, `retest_date`, `status`, `created_by`, `created_at`) 
            VALUES 
            (:id, :org_id, :batch_number, :product_id, :product_name, :batch_size_kg, :total_drums, :default_net_weight, :mfg_date, :expiry_date, :retest_date, :status, :created_by, NOW())");

        $stmtInsBatch->execute([
            ':id'                 => $batchId,
            ':org_id'             => $orgId,
            ':batch_number'       => $batchNumber,
            ':product_id'         => $productId,
            ':product_name'       => $productName,
            ':batch_size_kg'      => $batchSizeKg,
            ':total_drums'        => $totalDrums,
            ':default_net_weight' => $defaultNet,
            ':mfg_date'           => $mfgDate,
            ':expiry_date'        => $expiryDate,
            ':retest_date'        => $retestDate,
            ':status'             => $status,
            ':created_by'         => $creatorName
        ]);

        $stmtInsDrum = $pdo->prepare("INSERT INTO `drums` 
            (`organization_id`, `batch_id`, `drum_number`, `net_weight`, `gross_weight`, `tare_weight`, `status`, `reprint_count`) 
            VALUES 
            (:org_id, :batch_id, :drum_number, :net_weight, :gross_weight, :tare_weight, 'Pending', 0)");

        $savedDrums = [];
        foreach ($drumList as $idx => $d) {
            $dNum = (int)($d['drumNumber'] ?? ($idx + 1));
            $net = (float)($d['netWeight'] ?? $defaultNet);
            $gross = (float)($d['grossWeight'] ?? ($net + 2.20));
            $tare = (float)($d['tareWeight'] ?? round($gross - $net, 2));

            $stmtInsDrum->execute([
                ':org_id'       => $orgId,
                ':batch_id'     => $batchId,
                ':drum_number'  => $dNum,
                ':net_weight'   => $net,
                ':gross_weight' => $gross,
                ':tare_weight'  => $tare
            ]);

            $savedDrums[] = [
                'drumNumber'   => $dNum,
                'netWeight'    => $net,
                'grossWeight'  => $gross,
                'tareWeight'   => $tare,
                'sscc'         => null,
                'status'       => 'Pending',
                'reprintCount' => 0
            ];
        }

        // US FDA 21 CFR Part 11 ALCOA+ Audit Trail
        logAuditTrail($pdo, 'CREATE_BATCH', 'Batch Management', [
            'batch_ref' => $batchNumber,
            'new_value' => "Size: {$batchSizeKg} Kg | Total Drums: {$totalDrums} | Net: {$defaultNet} Kg",
            'reason'    => 'New manufacturing batch initiated via 2-Tab Production Dialog',
            'outcome'   => 'SUCCESS'
        ], $orgId, $currentUser);

        $pdo->commit();

        $createdBatch = [
            'id'               => $batchId,
            'batchNumber'      => $batchNumber,
            'productId'        => $productId,
            'productName'      => $productName,
            'batchSizeKg'      => $batchSizeKg,
            'totalDrums'       => $totalDrums,
            'defaultNetWeight' => $defaultNet,
            'mfgDate'          => $mfgDate,
            'expiryDate'       => $expiryDate,
            'retestDate'       => $retestDate,
            'status'           => $status,
            'createdAt'        => date('Y-m-d H:i:s'),
            'createdBy'        => $creatorName,
            'drums'            => $savedDrums
        ];

        sendSuccess($createdBatch, "Batch '$batchNumber' with $totalDrums drums generated successfully.", 201);
    }

    // ------------------------------------------------------------------------
    // ACTION: Bulk Update Drum Weights (Spreadsheet & [Fill All] tool)
    // ------------------------------------------------------------------------
    if ($action === 'update_drums') {
        $batchId = trim((string)($input['batch_id'] ?? ($input['batchId'] ?? ($_GET['batch_id'] ?? ''))));
        $drumsToUpdate = $input['drums'] ?? [];
        $reason = trim((string)($input['reason'] ?? 'Standard production drum weight adjustment'));

        if (empty($batchId) || !is_array($drumsToUpdate) || empty($drumsToUpdate)) {
            sendError('Batch ID and an array of drums are required.', 400);
        }

        $stmtBatch = $pdo->prepare("SELECT * FROM `batches` WHERE id = :id AND organization_id = :org_id LIMIT 1");
        $stmtBatch->execute([':id' => $batchId, ':org_id' => $orgId]);
        $batch = $stmtBatch->fetch(PDO::FETCH_ASSOC);

        if (!$batch) {
            sendError("Batch '$batchId' not found.", 404);
        }

        $pdo->beginTransaction();

        $stmtUpdDrum = $pdo->prepare("UPDATE `drums` SET 
            net_weight = :net, 
            gross_weight = :gross, 
            tare_weight = :tare 
            WHERE batch_id = :batch_id AND drum_number = :drum_num");

        $totalNetSum = 0.0;
        foreach ($drumsToUpdate as $d) {
            $dNum = (int)$d['drumNumber'];
            $net = (float)$d['netWeight'];
            $gross = (float)$d['grossWeight'];
            $tare = (float)($d['tareWeight'] ?? round($gross - $net, 2));

            $totalNetSum += $net;

            $stmtUpdDrum->execute([
                ':net'      => $net,
                ':gross'    => $gross,
                ':tare'     => $tare,
                ':batch_id' => $batchId,
                ':drum_num' => $dNum
            ]);
        }

        $drumCount = count($drumsToUpdate);
        $avgNet = round($totalNetSum / max(1, $drumCount), 2);

        // Update default_net_weight in batch
        $stmtUpdBatch = $pdo->prepare("UPDATE `batches` SET default_net_weight = :avg_net WHERE id = :id");
        $stmtUpdBatch->execute([':avg_net' => $avgNet, ':id' => $batchId]);

        // Audit Trail
        logAuditTrail($pdo, 'BATCH_DRUM_WEIGHTS_UPDATED', 'Batch Management', [
            'batch_ref' => $batch['batch_number'],
            'new_value' => "Updated weights for $drumCount drums | Total Net: {$totalNetSum} Kg",
            'reason'    => $reason,
            'outcome'   => 'SUCCESS'
        ], $orgId, $currentUser);

        $pdo->commit();

        sendSuccess([
            'batch_id'     => $batchId,
            'updatedDrums' => $drumCount,
            'totalNetKg'   => round($totalNetSum, 2)
        ], "Weights for $drumCount drums updated successfully.");
    }

    // ------------------------------------------------------------------------
    // ACTION: Authorize Batch (QA Line Clearance Electronic Signature)
    // ------------------------------------------------------------------------
    if ($action === 'authorize') {
        $batchId = trim((string)($input['batch_id'] ?? ($input['batchId'] ?? ($_GET['batch_id'] ?? ''))));
        $remarks = trim((string)($input['remarks'] ?? 'QA Line Clearance & Packaging Authorization certified'));

        if (empty($batchId)) {
            sendError('Batch ID is required for line clearance authorization.', 400);
        }

        $stmtBatch = $pdo->prepare("SELECT * FROM `batches` WHERE id = :id AND organization_id = :org_id LIMIT 1");
        $stmtBatch->execute([':id' => $batchId, ':org_id' => $orgId]);
        $batch = $stmtBatch->fetch(PDO::FETCH_ASSOC);

        if (!$batch) {
            sendError("Batch '$batchId' not found.", 404);
        }

        $approverSig = ($currentUser['name'] ?? 'Supervisor QA') . " ({$currentUser['role']})";
        $now = date('Y-m-d H:i:s');

        $stmtAuth = $pdo->prepare("UPDATE `batches` SET status = 'In Progress', authorized_by = :auth_by, authorized_at = :auth_at WHERE id = :id");
        $stmtAuth->execute([
            ':auth_by' => $approverSig,
            ':auth_at' => $now,
            ':id'      => $batchId
        ]);

        logAuditTrail($pdo, 'BATCH_LINE_CLEARANCE', 'Batch Management', [
            'batch_ref' => $batch['batch_number'],
            'old_value' => $batch['status'],
            'new_value' => 'In Progress',
            'reason'    => $remarks . " | Signed by: $approverSig",
            'outcome'   => 'SUCCESS'
        ], $orgId, $currentUser);

        sendSuccess([
            'id'           => $batchId,
            'status'       => 'In Progress',
            'authorizedBy' => $approverSig,
            'authorizedAt' => $now
        ], "Batch '{$batch['batch_number']}' released for line printing.");
    }

    // ------------------------------------------------------------------------
    // ACTION: Complete Batch (QA Release Closure)
    // ------------------------------------------------------------------------
    if ($action === 'complete') {
        $batchId = trim((string)($input['batch_id'] ?? ($input['batchId'] ?? ($_GET['batch_id'] ?? ''))));
        $reason = trim((string)($input['reason'] ?? 'All drum labels verified and batch completed for release'));

        if (empty($batchId)) {
            sendError('Batch ID is required for completion.', 400);
        }

        $stmtBatch = $pdo->prepare("SELECT * FROM `batches` WHERE id = :id AND organization_id = :org_id LIMIT 1");
        $stmtBatch->execute([':id' => $batchId, ':org_id' => $orgId]);
        $batch = $stmtBatch->fetch(PDO::FETCH_ASSOC);

        if (!$batch) {
            sendError("Batch '$batchId' not found.", 404);
        }

        $stmtComp = $pdo->prepare("UPDATE `batches` SET status = 'Completed' WHERE id = :id");
        $stmtComp->execute([':id' => $batchId]);

        logAuditTrail($pdo, 'BATCH_COMPLETED', 'Batch Management', [
            'batch_ref' => $batch['batch_number'],
            'old_value' => $batch['status'],
            'new_value' => 'Completed',
            'reason'    => $reason,
            'outcome'   => 'SUCCESS'
        ], $orgId, $currentUser);

        sendSuccess([
            'id'     => $batchId,
            'status' => 'Completed'
        ], "Batch '{$batch['batch_number']}' marked as Completed.");
    }

    // ------------------------------------------------------------------------
    // ACTION: Mark Drums Printed & Update SSCC (Print Event Logging)
    // ------------------------------------------------------------------------
    if ($action === 'print_drums') {
        $batchId = trim((string)($input['batch_id'] ?? ($input['batchId'] ?? ($_GET['batch_id'] ?? ''))));
        $drumNumbers = $input['drum_numbers'] ?? ($input['drumNumbers'] ?? []);
        $labelType = (string)($input['label_type'] ?? ($input['labelType'] ?? 'Original'));
        $templateId = (string)($input['template_id'] ?? ($input['templateId'] ?? ''));

        if (empty($batchId) || empty($drumNumbers) || !is_array($drumNumbers)) {
            sendError('Batch ID and an array of drum numbers are required.', 400);
        }

        $stmtBatch = $pdo->prepare("SELECT * FROM `batches` WHERE id = :id AND organization_id = :org_id LIMIT 1");
        $stmtBatch->execute([':id' => $batchId, ':org_id' => $orgId]);
        $batch = $stmtBatch->fetch(PDO::FETCH_ASSOC);

        if (!$batch) {
            sendError("Batch '$batchId' not found.", 404);
        }

        $pdo->beginTransaction();

        $stmtUpd = $pdo->prepare("UPDATE `drums` SET 
            status = 'Printed', 
            label_generated_at = NOW(),
            sscc = COALESCE(sscc, :sscc)
            WHERE batch_id = :batch_id AND organization_id = :org_id AND drum_number = :drum_num AND status = 'Pending'");

        $stmtSer = $pdo->prepare("SELECT next_serial_reference FROM `company_settings` WHERE organization_id = :org_id LIMIT 1 FOR UPDATE");
        $stmtSer->execute([':org_id' => $orgId]);
        $serialTracker = (int)($stmtSer->fetchColumn() ?: 1);

        $printedCount = 0;
        foreach ($drumNumbers as $dNum) {
            $generatedSscc = generateSscc($companyPrefix, $serialTracker);
            $stmtUpd->execute([
                ':sscc'     => $generatedSscc,
                ':batch_id' => $batchId,
                ':org_id'   => $orgId,
                ':drum_num' => (int)$dNum
            ]);
            if ($stmtUpd->rowCount() > 0) {
                $serialTracker++;
                $printedCount++;
            }
        }

        $pdo->prepare("UPDATE `company_settings` SET next_serial_reference = :next WHERE organization_id = :org_id")
            ->execute([':next' => $serialTracker, ':org_id' => $orgId]);

        // Check if all drums in this batch are now Printed (or Damaged) -> mark Batch as Completed
        $stmtRem = $pdo->prepare("SELECT COUNT(*) FROM `drums` WHERE batch_id = :batch_id AND organization_id = :org_id AND status NOT IN ('Printed', 'Damaged')");
        $stmtRem->execute([':batch_id' => $batchId, ':org_id' => $orgId]);
        $remainingPending = (int)$stmtRem->fetchColumn();

        $newBatchStatus = ($remainingPending === 0) ? 'Completed' : 'In Progress';
        if ($batch['status'] !== $newBatchStatus) {
            $pdo->prepare("UPDATE `batches` SET status = :status WHERE id = :id AND organization_id = :org_id")
                ->execute([':status' => $newBatchStatus, ':id' => $batchId, ':org_id' => $orgId]);
        }

        $drumCount = $printedCount;
        $pdo->prepare("UPDATE `organizations` SET total_drums_printed = total_drums_printed + :cnt WHERE id = :org_id")
            ->execute([':cnt' => $drumCount, ':org_id' => $orgId]);

        logAuditTrail($pdo, 'PRINT_DRUM_LABELS', 'Serialization', [
            'batch_ref' => $batch['batch_number'],
            'new_value' => "$drumCount drum label(s) printed | Type: $labelType | Template: $templateId | Batch Status: $newBatchStatus",
            'reason'    => "Validated thermal drum printing for drums: " . implode(', ', array_slice($drumNumbers, 0, 10)) . (count($drumNumbers) > 10 ? '...' : ''),
            'outcome'   => 'SUCCESS'
        ], $orgId, $currentUser);

        $pdo->commit();

        if ($drumCount > 0 && function_exists('notifyAdminActivity')) {
            notifyAdminActivity($pdo, $orgId, $currentUser ?? ['name' => 'Operator', 'role' => 'Operator'], 'OPERATOR_PRINT', "Drum Labels Printed ({$batch['batch_number']})", [
                'Batch'        => $batch['batch_number'],
                'Drums Printed'=> (string)$drumCount,
                'Batch Status' => $newBatchStatus
            ]);
        }

        sendSuccess([
            'batch_id'     => $batchId,
            'batch_status' => $newBatchStatus,
            'printedDrums' => $drumNumbers,
            'count'        => $drumCount
        ], "$drumCount drum label(s) marked as Printed.");
    }

    // ------------------------------------------------------------------------
    // ACTION: Request Reprint (Operator submits mandatory reason for Supervisor)
    // ------------------------------------------------------------------------
    if ($action === 'request_reprint') {
        $batchId = trim((string)($input['batch_id'] ?? ($input['batchId'] ?? '')));
        $drumNum = (int)($input['drum_number'] ?? ($input['drumNumber'] ?? 0));
        $reason  = trim((string)($input['reason'] ?? ''));

        if (empty($batchId) || $drumNum <= 0 || empty($reason)) {
            sendError('Batch ID, Drum Number, and a mandatory reason are required to request a reprint.', 400);
        }

        $stmtD = $pdo->prepare("SELECT d.*, b.batch_number FROM `drums` d INNER JOIN `batches` b ON d.batch_id = b.id WHERE d.batch_id = :bid AND d.organization_id = :org_id AND d.drum_number = :dnum LIMIT 1");
        $stmtD->execute([':bid' => $batchId, ':org_id' => $orgId, ':dnum' => $drumNum]);
        $drumRow = $stmtD->fetch(PDO::FETCH_ASSOC);
        if (!$drumRow) {
            sendError("Drum #$drumNum not found in batch.", 404);
        }
        if ($drumRow['status'] === 'Pending') {
            sendError("Drum #$drumNum has not been printed yet.", 400);
        }

        $requester = ($currentUser['name'] ?? 'Operator') . ' (' . ($currentUser['role'] ?? 'Operator') . ')';
        $nowStr = date('Y-m-d H:i:s');
        $pdo->prepare("UPDATE `drums` SET
            pending_request_type = 'REPRINT',
            pending_request_reason = :reason,
            pending_disposition = NULL,
            pending_requested_by = :req_by,
            pending_requested_at = :req_at
            WHERE batch_id = :bid AND organization_id = :org_id AND drum_number = :dnum")
            ->execute([':reason' => $reason, ':req_by' => $requester, ':req_at' => $nowStr, ':bid' => $batchId, ':org_id' => $orgId, ':dnum' => $drumNum]);

        logAuditTrail($pdo, 'REPRINT_REQUEST_SUBMITTED', 'Serialization', [
            'batch_ref' => $drumRow['batch_number'],
            'drum_ref'  => "Drum #$drumNum",
            'sscc'      => $drumRow['sscc'] ?? null,
            'new_value' => 'Pending Supervisor Review (REPRINT)',
            'reason'    => $reason,
            'outcome'   => 'SUCCESS'
        ], $orgId, $currentUser);

        if (function_exists('notifyAdminActivity')) {
            notifyAdminActivity($pdo, $orgId, $currentUser ?? ['name' => 'Operator', 'role' => 'Operator'], 'REPRINT_DAMAGE', "Reprint Request Submitted ({$drumRow['batch_number']} Drum #$drumNum)", [
                'Batch'     => $drumRow['batch_number'],
                'Drum'      => "#$drumNum",
                'SSCC'      => $drumRow['sscc'] ?? 'N/A',
                'Requester' => $requester,
                'Reason'    => $reason
            ]);
        }

        sendSuccess(['batch_id' => $batchId, 'drumNumber' => $drumNum, 'pendingRequestType' => 'REPRINT', 'pendingRequestReason' => $reason, 'pendingRequestedBy' => $requester, 'pendingRequestedAt' => $nowStr], 'Reprint request submitted for Supervisor review.');
    }

    // ------------------------------------------------------------------------
    // ACTION: Request Damaged Label (Operator submits mandatory reason for Supervisor)
    // ------------------------------------------------------------------------
    if ($action === 'request_damage') {
        $batchId     = trim((string)($input['batch_id'] ?? ($input['batchId'] ?? '')));
        $drumNum     = (int)($input['drum_number'] ?? ($input['drumNumber'] ?? 0));
        $reason      = trim((string)($input['reason'] ?? ''));
        $disposition = trim((string)($input['disposition'] ?? 'Scrapped & Destroyed under QA Supervision'));

        if (empty($batchId) || $drumNum <= 0 || empty($reason)) {
            sendError('Batch ID, Drum Number, and a mandatory damage description are required.', 400);
        }

        $stmtD = $pdo->prepare("SELECT d.*, b.batch_number FROM `drums` d INNER JOIN `batches` b ON d.batch_id = b.id WHERE d.batch_id = :bid AND d.organization_id = :org_id AND d.drum_number = :dnum LIMIT 1");
        $stmtD->execute([':bid' => $batchId, ':org_id' => $orgId, ':dnum' => $drumNum]);
        $drumRow = $stmtD->fetch(PDO::FETCH_ASSOC);
        if (!$drumRow) {
            sendError("Drum #$drumNum not found in batch.", 404);
        }

        $requester = ($currentUser['name'] ?? 'Operator') . ' (' . ($currentUser['role'] ?? 'Operator') . ')';
        $nowStr = date('Y-m-d H:i:s');
        $pdo->prepare("UPDATE `drums` SET
            pending_request_type = 'DAMAGE',
            pending_request_reason = :reason,
            pending_disposition = :disp,
            pending_requested_by = :req_by,
            pending_requested_at = :req_at
            WHERE batch_id = :bid AND organization_id = :org_id AND drum_number = :dnum")
            ->execute([':reason' => $reason, ':disp' => $disposition, ':req_by' => $requester, ':req_at' => $nowStr, ':bid' => $batchId, ':org_id' => $orgId, ':dnum' => $drumNum]);

        logAuditTrail($pdo, 'DAMAGE_REQUEST_SUBMITTED', 'Serialization', [
            'batch_ref' => $drumRow['batch_number'],
            'drum_ref'  => "Drum #$drumNum",
            'sscc'      => $drumRow['sscc'] ?? null,
            'new_value' => "Pending Supervisor Review (DAMAGE - $disposition)",
            'reason'    => $reason,
            'outcome'   => 'SUCCESS'
        ], $orgId, $currentUser);

        if (function_exists('notifyAdminActivity')) {
            notifyAdminActivity($pdo, $orgId, $currentUser ?? ['name' => 'Operator', 'role' => 'Operator'], 'REPRINT_DAMAGE', "Damaged Label Report Submitted ({$drumRow['batch_number']} Drum #$drumNum)", [
                'Batch'       => $drumRow['batch_number'],
                'Drum'        => "#$drumNum",
                'SSCC'        => $drumRow['sscc'] ?? 'N/A',
                'Disposition' => $disposition,
                'Requester'   => $requester,
                'Reason'      => $reason
            ]);
        }

        sendSuccess(['batch_id' => $batchId, 'drumNumber' => $drumNum, 'pendingRequestType' => 'DAMAGE', 'pendingRequestReason' => $reason, 'pendingDisposition' => $disposition, 'pendingRequestedBy' => $requester, 'pendingRequestedAt' => $nowStr], 'Damaged label report submitted for Supervisor review.');
    }

    // ------------------------------------------------------------------------
    // ACTION: Supervisor Reviews Reprint / Damage Request (Approve or Reject)
    // ------------------------------------------------------------------------
    if ($action === 'review_drum_request') {
        $role = (string)($currentUser['role'] ?? 'Operator');
        if (!in_array($role, ['Supervisor', 'Admin', 'SuperAdmin'], true)) {
            sendError('Access Denied: Only QA Supervisor or Admin can approve/reject reprint or damage requests.', 403);
        }

        $batchId    = trim((string)($input['batch_id'] ?? ($input['batchId'] ?? '')));
        $drumNum    = (int)($input['drum_number'] ?? ($input['drumNumber'] ?? 0));
        $approved   = !empty($input['approved']);
        $reviewNote = trim((string)($input['review_note'] ?? ($input['reason'] ?? '')));

        if (empty($batchId) || $drumNum <= 0) {
            sendError('Batch ID and Drum Number are required.', 400);
        }

        $stmtD = $pdo->prepare("SELECT d.*, b.batch_number FROM `drums` d INNER JOIN `batches` b ON d.batch_id = b.id WHERE d.batch_id = :bid AND d.organization_id = :org_id AND d.drum_number = :dnum LIMIT 1");
        $stmtD->execute([':bid' => $batchId, ':org_id' => $orgId, ':dnum' => $drumNum]);
        $drumRow = $stmtD->fetch(PDO::FETCH_ASSOC);
        if (!$drumRow || empty($drumRow['pending_request_type'])) {
            sendError("No pending request found for Drum #$drumNum.", 404);
        }

        $reqType = $drumRow['pending_request_type'];
        $reviewer = ($currentUser['name'] ?? 'Supervisor') . " ($role)";
        $nowStr = date('Y-m-d H:i:s');

        if ($approved) {
            if ($reqType === 'REPRINT') {
                $pdo->prepare("UPDATE `drums` SET
                    reprint_approved = 1,
                    reprint_approved_by = :rev,
                    reprint_approved_at = :rev_at,
                    pending_request_type = NULL,
                    pending_request_reason = NULL,
                    pending_disposition = NULL,
                    pending_requested_by = NULL,
                    pending_requested_at = NULL
                    WHERE batch_id = :bid AND organization_id = :org_id AND drum_number = :dnum")
                    ->execute([':rev' => $reviewer, ':rev_at' => $nowStr, ':bid' => $batchId, ':org_id' => $orgId, ':dnum' => $drumNum]);

                logAuditTrail($pdo, 'REPRINT_REQUEST_APPROVED', 'Serialization', [
                    'batch_ref' => $drumRow['batch_number'],
                    'drum_ref'  => "Drum #$drumNum",
                    'sscc'      => $drumRow['sscc'] ?? null,
                    'old_value' => 'Blocked (Printed)',
                    'new_value' => "1-Time Reprint Unlocked by $reviewer",
                    'reason'    => $reviewNote ?: $drumRow['pending_request_reason'],
                    'outcome'   => 'SUCCESS'
                ], $orgId, $currentUser);
            } else {
                // DAMAGE approved -> mark Damaged AND unlock 1-time replacement reprint for Operator
                $pdo->prepare("UPDATE `drums` SET
                    status = 'Damaged',
                    damaged_reason = :d_reason,
                    damaged_at = :d_at,
                    damaged_disposition = :d_disp,
                    reprint_approved = 1,
                    reprint_approved_by = :rev,
                    reprint_approved_at = :rev_at,
                    pending_request_type = NULL,
                    pending_request_reason = NULL,
                    pending_disposition = NULL,
                    pending_requested_by = NULL,
                    pending_requested_at = NULL
                    WHERE batch_id = :bid AND organization_id = :org_id AND drum_number = :dnum")
                    ->execute([
                        ':d_reason' => $drumRow['pending_request_reason'],
                        ':d_at'     => $nowStr,
                        ':d_disp'   => $drumRow['pending_disposition'] ?: 'Scrapped & Destroyed under QA Supervision',
                        ':rev'      => $reviewer,
                        ':rev_at'   => $nowStr,
                        ':bid'      => $batchId,
                        ':org_id'   => $orgId,
                        ':dnum'     => $drumNum
                    ]);

                logAuditTrail($pdo, 'DAMAGE_REQUEST_APPROVED', 'Serialization', [
                    'batch_ref' => $drumRow['batch_number'],
                    'drum_ref'  => "Drum #$drumNum",
                    'sscc'      => $drumRow['sscc'] ?? null,
                    'old_value' => $drumRow['status'],
                    'new_value' => 'Damaged (' . ($drumRow['pending_disposition'] ?: 'Scrapped') . ')',
                    'reason'    => $reviewNote ?: $drumRow['pending_request_reason'],
                    'outcome'   => 'SUCCESS'
                ], $orgId, $currentUser);
            }
        } else {
            // Rejected
            $pdo->prepare("UPDATE `drums` SET
                pending_request_type = NULL,
                pending_request_reason = NULL,
                pending_disposition = NULL,
                pending_requested_by = NULL,
                pending_requested_at = NULL
                WHERE batch_id = :bid AND organization_id = :org_id AND drum_number = :dnum")
                ->execute([':bid' => $batchId, ':org_id' => $orgId, ':dnum' => $drumNum]);

            logAuditTrail($pdo, 'DRUM_REQUEST_REJECTED', 'Serialization', [
                'batch_ref' => $drumRow['batch_number'],
                'drum_ref'  => "Drum #$drumNum",
                'sscc'      => $drumRow['sscc'] ?? null,
                'old_value' => "Pending $reqType Request",
                'new_value' => "Rejected by $reviewer",
                'reason'    => $reviewNote ?: 'Rejected during QA Supervisor review',
                'outcome'   => 'SUCCESS'
            ], $orgId, $currentUser);
        }

        if (function_exists('notifyAdminActivity')) {
            notifyAdminActivity($pdo, $orgId, $currentUser ?? ['name' => 'Supervisor', 'role' => 'Supervisor'], 'SUPERVISOR_AUTH', "Drum #$drumNum $reqType Request " . ($approved ? 'Approved' : 'Rejected'), [
                'Batch'       => $drumRow['batch_number'],
                'Drum'        => "#$drumNum",
                'Request'     => $reqType,
                'Decision'    => $approved ? 'Approved' : 'Rejected',
                'Reviewed By' => $reviewer
            ]);
        }

        sendSuccess([
            'batch_id'   => $batchId,
            'drumNumber' => $drumNum,
            'reqType'    => $reqType,
            'approved'   => $approved,
            'reviewedBy' => $reviewer,
            'reviewedAt' => $nowStr
        ], $approved ? "$reqType request approved for Drum #$drumNum." : "$reqType request rejected for Drum #$drumNum.");
    }

    // ------------------------------------------------------------------------
    // ACTION: Execute Approved 1-Time Reprint (Reuses exact SSCC, then re-locks)
    // ------------------------------------------------------------------------
    if ($action === 'reprint_approved_drum') {
        $batchId = trim((string)($input['batch_id'] ?? ($input['batchId'] ?? '')));
        $drumNum = (int)($input['drum_number'] ?? ($input['drumNumber'] ?? 0));

        if (empty($batchId) || $drumNum <= 0) {
            sendError('Batch ID and Drum Number are required.', 400);
        }

        $stmtD = $pdo->prepare("SELECT d.*, b.batch_number FROM `drums` d INNER JOIN `batches` b ON d.batch_id = b.id WHERE d.batch_id = :bid AND d.organization_id = :org_id AND d.drum_number = :dnum LIMIT 1");
        $stmtD->execute([':bid' => $batchId, ':org_id' => $orgId, ':dnum' => $drumNum]);
        $drumRow = $stmtD->fetch(PDO::FETCH_ASSOC);
        if (!$drumRow) {
            sendError("Drum #$drumNum not found.", 404);
        }
        if (empty($drumRow['reprint_approved'])) {
            sendError("Access Denied: Supervisor approval is required before reprinting Drum #$drumNum.", 403);
        }

        $newCount = ((int)($drumRow['reprint_count'] ?? 0)) + 1;
        $nowStr = date('Y-m-d H:i:s');
        $pdo->prepare("UPDATE `drums` SET
            status = 'Printed',
            reprint_count = :rc,
            reprint_approved = 0,
            label_generated_at = :lga
            WHERE batch_id = :bid AND organization_id = :org_id AND drum_number = :dnum")
            ->execute([':rc' => $newCount, ':lga' => $nowStr, ':bid' => $batchId, ':org_id' => $orgId, ':dnum' => $drumNum]);

        logAuditTrail($pdo, 'REPRINT_LABEL_EXECUTED', 'Serialization', [
            'batch_ref' => $drumRow['batch_number'],
            'drum_ref'  => "Drum #$drumNum",
            'sscc'      => $drumRow['sscc'] ?? null,
            'new_value' => "Reprint #$newCount Executed (Approved by {$drumRow['reprint_approved_by']})",
            'reason'    => 'Authorized 1-time reprint executed and drum re-locked',
            'outcome'   => 'SUCCESS'
        ], $orgId, $currentUser);

        sendSuccess([
            'batch_id'     => $batchId,
            'drumNumber'   => $drumNum,
            'reprintCount' => $newCount,
            'sscc'         => $drumRow['sscc']
        ], "Reprint #$newCount executed for Drum #$drumNum.");
    }

    sendError("Unknown action '$action'.", 400);

} catch (PDOException $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    sendError('Database error during batch operation: ' . $e->getMessage(), 500);
}
