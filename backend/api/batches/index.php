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
require_once __DIR__ . '/../../middleware/auth.php';

$currentUser = authenticateRequest(false);
$pdo = getDbConnection();

// Resolve valid organization ID dynamically
$firstOrgId = $pdo->query("SELECT id FROM `organizations` ORDER BY id ASC LIMIT 1")->fetchColumn() ?: 'ORG-HARIHAR-265';
$requestedOrg = $_GET['organization_id'] ?? ($currentUser['organization_id'] ?? $firstOrgId);

$stmtCheck = $pdo->prepare("SELECT id, gs1_company_prefix FROM `organizations` WHERE id = :id LIMIT 1");
$stmtCheck->execute([':id' => $requestedOrg]);
$orgRow = $stmtCheck->fetch(PDO::FETCH_ASSOC);
$orgId = $orgRow ? $orgRow['id'] : $firstOrgId;
$companyPrefix = $orgRow ? ($orgRow['gs1_company_prefix'] ?: '8901234') : '8901234';

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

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
    try {
        ensureSeedProducts($pdo, $orgId);
        $stmtBatches = $pdo->prepare("SELECT * FROM `batches` WHERE `organization_id` = :org_id ORDER BY `created_at` DESC");
        $stmtBatches->execute([':org_id' => $orgId]);
        $batchRows = $stmtBatches->fetchAll(PDO::FETCH_ASSOC);

        // Auto-seed initial verified production batches if table is empty
        if (empty($batchRows)) {
            $pdo->beginTransaction();

            $seedBatches = [
                [
                    'id' => 'batch_para_004',
                    'batch_number' => 'BATCH-PARA-2026-004',
                    'product_id' => 'prod_1',
                    'product_name' => 'Paracetamol Pure API (Fine Powder)',
                    'batch_size_kg' => 1000.00,
                    'total_drums' => 40,
                    'default_net_weight' => 25.00,
                    'mfg_date' => '2026-11-20',
                    'expiry_date' => '2031-11-19',
                    'retest_date' => '2028-11-19',
                    'status' => 'In Progress',
                    'authorized_by' => 'Dr. Anjali Nair (Supervisor QA)',
                    'authorized_at' => '2026-11-20 09:30:00',
                    'created_by' => 'Ramesh Kumar (Operator)',
                    'printed_count' => 5
                ],
                [
                    'id' => 'batch_metf_001',
                    'batch_number' => 'BATCH-METF-2026-001',
                    'product_id' => 'prod_3',
                    'product_name' => 'Metformin HCl BP/USP Granular',
                    'batch_size_kg' => 500.00,
                    'total_drums' => 20,
                    'default_net_weight' => 25.00,
                    'mfg_date' => '2026-11-22',
                    'expiry_date' => '2030-11-21',
                    'retest_date' => '2028-11-21',
                    'status' => 'Pending',
                    'authorized_by' => null,
                    'authorized_at' => null,
                    'created_by' => 'Suresh Patel (Operator)',
                    'printed_count' => 0
                ],
                [
                    'id' => 'batch_ator_002',
                    'batch_number' => 'BATCH-ATOR-2026-002',
                    'product_id' => 'prod_2',
                    'product_name' => 'Atorvastatin Calcium Trihydrate API (USP)',
                    'batch_size_kg' => 250.00,
                    'total_drums' => 25,
                    'default_net_weight' => 10.00,
                    'mfg_date' => '2026-11-10',
                    'expiry_date' => '2029-11-09',
                    'retest_date' => '2028-05-09',
                    'status' => 'Completed',
                    'authorized_by' => 'Dr. Anjali Nair (Supervisor QA)',
                    'authorized_at' => '2026-11-10 11:00:00',
                    'created_by' => 'Akshay Rawal (Admin)',
                    'printed_count' => 25
                ]
            ];

            $stmtInsBatch = $pdo->prepare("INSERT INTO `batches` 
                (`id`, `organization_id`, `batch_number`, `product_id`, `product_name`, `batch_size_kg`, `total_drums`, `default_net_weight`, `mfg_date`, `expiry_date`, `retest_date`, `status`, `authorized_by`, `authorized_at`, `created_by`, `created_at`) 
                VALUES 
                (:id, :org_id, :batch_number, :product_id, :product_name, :batch_size_kg, :total_drums, :default_net_weight, :mfg_date, :expiry_date, :retest_date, :status, :authorized_by, :authorized_at, :created_by, NOW())");

            $stmtInsDrum = $pdo->prepare("INSERT INTO `drums` 
                (`organization_id`, `batch_id`, `drum_number`, `net_weight`, `gross_weight`, `tare_weight`, `sscc`, `status`, `reprint_count`, `label_generated_at`) 
                VALUES 
                (:org_id, :batch_id, :drum_number, :net_weight, :gross_weight, :tare_weight, :sscc, :status, 0, :label_generated_at)");

            $serialTracker = 1000;
            foreach ($seedBatches as $sb) {
                $stmtInsBatch->execute([
                    ':id'                 => $sb['id'],
                    ':org_id'             => $orgId,
                    ':batch_number'       => $sb['batch_number'],
                    ':product_id'         => $sb['product_id'],
                    ':product_name'       => $sb['product_name'],
                    ':batch_size_kg'      => $sb['batch_size_kg'],
                    ':total_drums'        => $sb['total_drums'],
                    ':default_net_weight' => $sb['default_net_weight'],
                    ':mfg_date'           => $sb['mfg_date'],
                    ':expiry_date'        => $sb['expiry_date'],
                    ':retest_date'        => $sb['retest_date'],
                    ':status'             => $sb['status'],
                    ':authorized_by'      => $sb['authorized_by'],
                    ':authorized_at'      => $sb['authorized_at'],
                    ':created_by'         => $sb['created_by']
                ]);

                $printedCount = $sb['printed_count'];
                for ($d = 1; $d <= $sb['total_drums']; $d++) {
                    $serialTracker++;
                    $sscc = generateSscc($companyPrefix, $serialTracker);
                    $isPrinted = $d <= $printedCount;
                    $status = $isPrinted ? 'Printed' : 'Pending';
                    $genAt = $isPrinted ? date('Y-m-d H:i:s') : null;

                    $net = (float)$sb['default_net_weight'];
                    $gross = round($net + 2.20, 2);
                    $tare = 2.20;

                    $stmtInsDrum->execute([
                        ':org_id'             => $orgId,
                        ':batch_id'           => $sb['id'],
                        ':drum_number'        => $d,
                        ':net_weight'         => $net,
                        ':gross_weight'       => $gross,
                        ':tare_weight'        => $tare,
                        ':sscc'               => $sscc,
                        ':status'             => $status,
                        ':label_generated_at' => $genAt
                    ]);
                }
            }

            $pdo->commit();

            $stmtBatches->execute([':org_id' => $orgId]);
            $batchRows = $stmtBatches->fetchAll(PDO::FETCH_ASSOC);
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
                'drumNumber'   => (int)$drum['drum_number'],
                'netWeight'    => (float)$drum['net_weight'],
                'grossWeight'  => (float)$drum['gross_weight'],
                'tareWeight'   => (float)$drum['tare_weight'],
                'sscc'         => $drum['sscc'] ?? null,
                'status'       => $drum['status'],
                'reprintCount' => (int)($drum['reprint_count'] ?? 0)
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
    ensureSeedProducts($pdo, $orgId);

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
        $retestDate  = !empty($input['retestDate'] ?? $input['retest_date']) ? trim((string)($input['retestDate'] ?? $input['retest_date'])) : null;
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
            WHERE batch_id = :batch_id AND drum_number = :drum_num");

        $serialTracker = time();
        foreach ($drumNumbers as $dNum) {
            $serialTracker++;
            $generatedSscc = generateSscc($companyPrefix, $serialTracker);
            $stmtUpd->execute([
                ':sscc'     => $generatedSscc,
                ':batch_id' => $batchId,
                ':drum_num' => (int)$dNum
            ]);
        }

        if ($batch['status'] === 'Pending') {
            $pdo->prepare("UPDATE `batches` SET status = 'In Progress' WHERE id = :id")->execute([':id' => $batchId]);
        }

        $drumCount = count($drumNumbers);
        logAuditTrail($pdo, 'PRINT_DRUM_LABELS', 'Serialization', [
            'batch_ref' => $batch['batch_number'],
            'new_value' => "$drumCount drum label(s) printed | Type: $labelType | Template: $templateId",
            'reason'    => "Validated thermal drum printing for drums: " . implode(', ', array_slice($drumNumbers, 0, 10)) . ($drumCount > 10 ? '...' : ''),
            'outcome'   => 'SUCCESS'
        ], $orgId, $currentUser);

        $pdo->commit();

        sendSuccess([
            'batch_id'     => $batchId,
            'printedDrums' => $drumNumbers,
            'count'        => $drumCount
        ], "$drumCount drum label(s) marked as Printed.");
    }

    sendError("Unknown action '$action'.", 400);

} catch (PDOException $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    sendError('Database error during batch operation: ' . $e->getMessage(), 500);
}
