<?php
/**
 * ============================================================================
 * PRODUCT MASTER BACKEND API & MAKER-CHECKER QA VERIFICATION SUITE
 * ============================================================================
 */

declare(strict_types=1);

require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/../middleware/auth.php';

$pdo = getDbConnection();
$orgId = 'ORG-HARIHAR-265';

echo "========================================================\n";
echo "PRODUCT MASTER API & MYSQL PERSISTENCE VERIFICATION\n";
echo "========================================================\n\n";

// Obtain real Admin token via HTTP login
function loginAdminToken(): string {
    $ch = curl_init('http://localhost:5173/api/auth/login.php');
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    curl_setopt($ch, CURLOPT_POST, true);
    curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode([
        'email'           => 'rawalakshay1188@gmail.com',
        'password'        => 'Akshay@0712',
        'organization_id' => 'ORG-HARIHAR-265'
    ]));
    curl_setopt($ch, CURLOPT_HTTPHEADER, ['Content-Type: application/json']);
    $res = json_decode((string)curl_exec($ch), true);
    return $res['data']['token'] ?? '';
}

$adminToken = loginAdminToken();
if (empty($adminToken)) {
    echo "[FAIL] Could not authenticate Plant Admin.\n";
    exit(1);
}

// Create a signed QA Supervisor token using standard app auth helper
$supervisorToken = generateToken([
    'id'              => 'usr_upervisor_7c23d86d',
    'name'            => 'Mahesh (QA Supervisor)',
    'email'           => 'priyanshupatel0773@gmail.com',
    'role'            => 'Supervisor',
    'organization_id' => $orgId
]);

// -----------------------------------------------------------------------------
// TEST 1: GET /api/products/index.php
// -----------------------------------------------------------------------------
echo "TEST 1: Fetch Products Catalog from MySQL...\n";
$ch = curl_init("http://localhost:5173/api/products/index.php?organization_id=$orgId");
curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
curl_setopt($ch, CURLOPT_HTTPHEADER, ["Authorization: Bearer $adminToken"]);
$resp = (string)curl_exec($ch);
$code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
$json = json_decode($resp, true);

if ($code === 200 && !empty($json['success']) && count($json['data']) >= 3) {
    echo "  HTTP Code: $code\n";
    echo "  [PASS] Retrieved " . count($json['data']) . " product(s) from MySQL.\n";
    echo "         Sample: {$json['data'][0]['name']} ({$json['data'][0]['code']}) | Status: {$json['data'][0]['status']}\n";
} else {
    echo "  [FAIL] Failed to retrieve products: $resp\n";
    exit(1);
}

// -----------------------------------------------------------------------------
// TEST 2: POST /api/products/index.php (Admin creates -> Pending Approval)
// -----------------------------------------------------------------------------
echo "\nTEST 2: Admin Registers New Product (Maker-Checker Pending Approval)...\n";
$testCode = 'API-TEST-' . date('His');
$ch = curl_init("http://localhost:5173/api/products/index.php?organization_id=$orgId");
curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
curl_setopt($ch, CURLOPT_POST, true);
curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode([
    'name'              => 'Azithromycin Dihydrate Micronized API',
    'code'              => $testCode,
    'apiName'           => 'Azithromycin USP',
    'brandName'         => 'Azithro-Pure',
    'gtin14'            => '08901234998877',
    'mfgLicenseNumber'  => 'G/25/1842-A',
    'storageConditions' => 'Store below 25°C in tight container',
    'ndc'               => '70518-8899-01',
    'casNumber'         => '117772-70-0',
    'pharmacopeia'      => 'USP',
    'potencyAssay'      => '945 ug/mg - 1030 ug/mg',
    'hsCode'            => '29415000',
    'countryOfOrigin'   => 'India',
    'cautionText'       => 'MACROLIDE ANTIBIOTIC API. MANUFACTURING USE ONLY.',
    'customField1'      => 'Particle Size D90 < 15 microns',
    'customField2'      => 'Water: 4.0% - 5.0%',
    'customField3'      => 'Grade: Export USP',
    'reason'            => 'New API validation batch registration'
]));
curl_setopt($ch, CURLOPT_HTTPHEADER, [
    'Content-Type: application/json',
    "Authorization: Bearer $adminToken"
]);
$resp = (string)curl_exec($ch);
$code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
$json = json_decode($resp, true);

if ($code === 201 && !empty($json['success']) && $json['data']['status'] === 'Pending Approval') {
    $createdId = $json['data']['id'];
    echo "  HTTP Code: $code\n";
    echo "  [PASS] Product created with ID=$createdId, Code=$testCode, Status={$json['data']['status']}\n";
    echo "         CustomField1 persisted: {$json['data']['customField1']}\n";
} else {
    echo "  [FAIL] Failed to create product: $resp\n";
    exit(1);
}

// -----------------------------------------------------------------------------
// TEST 3: Admin Edits Product -> Staged Pending Changes Diff
// -----------------------------------------------------------------------------
echo "\nTEST 3: Admin Submits Monograph Update (Staged Pending Changes Diff)...\n";
$ch = curl_init("http://localhost:5173/api/products/index.php?action=update&organization_id=$orgId");
curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
curl_setopt($ch, CURLOPT_POST, true);
curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode([
    'id'           => $createdId,
    'potencyAssay' => '950 ug/mg - 1025 ug/mg',
    'customField1' => 'Particle Size D90 < 10 microns',
    'reason'       => 'Tightened potency and micronization tolerance'
]));
curl_setopt($ch, CURLOPT_HTTPHEADER, [
    'Content-Type: application/json',
    "Authorization: Bearer $adminToken"
]);
$resp = (string)curl_exec($ch);
$code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
$json = json_decode($resp, true);

if ($code === 200 && !empty($json['success']) && !empty($json['data']['pendingChanges']['potencyAssay'])) {
    echo "  HTTP Code: $code\n";
    echo "  [PASS] Staged pendingChanges recorded: potencyAssay={$json['data']['pendingChanges']['potencyAssay']}\n";
} else {
    echo "  [FAIL] Maker-Checker staging failed: $resp\n";
    exit(1);
}

// -----------------------------------------------------------------------------
// TEST 4: QA Supervisor Approves & Activates Changes
// -----------------------------------------------------------------------------
echo "\nTEST 4: QA Supervisor Approves Monograph Changes (Status -> Active)...\n";
$ch = curl_init("http://localhost:5173/api/products/index.php?action=approve&organization_id=$orgId");
curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
curl_setopt($ch, CURLOPT_POST, true);
curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode([
    'id'       => $createdId,
    'approved' => true,
    'reason'   => 'Verified against USP monograph CoA Certificate'
]));
curl_setopt($ch, CURLOPT_HTTPHEADER, [
    'Content-Type: application/json',
    "Authorization: Bearer $supervisorToken"
]);
$resp = (string)curl_exec($ch);
$code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
$json = json_decode($resp, true);

if ($code === 200 && !empty($json['success']) && $json['data']['status'] === 'Active' && $json['data']['potencyAssay'] === '950 ug/mg - 1025 ug/mg') {
    echo "  HTTP Code: $code\n";
    echo "  [PASS] QA Approval succeeded! Status={$json['data']['status']}, Updated Assay={$json['data']['potencyAssay']}\n";
} else {
    echo "  [FAIL] QA Approval failed: $resp\n";
    exit(1);
}

// -----------------------------------------------------------------------------
// TEST 5: Verify SSCC Barcode Scanner Endpoint on Batches API
// -----------------------------------------------------------------------------
echo "\nTEST 5: Verify Handheld Barcode Scanner Lookup (?action=scan_sscc)...\n";
$stmtDrum = $pdo->prepare("SELECT sscc FROM `drums` WHERE `organization_id` = :org_id AND `sscc` IS NOT NULL AND `status` = 'Printed' LIMIT 1");
$stmtDrum->execute([':org_id' => $orgId]);
$sampleSscc = (string)$stmtDrum->fetchColumn();

if (empty($sampleSscc)) {
    echo "  [WARN] No printed drum SSCC found to test scan.\n";
} else {
    $ch = curl_init("http://localhost:5173/api/batches/index.php?action=scan_sscc&sscc=" . urlencode($sampleSscc) . "&organization_id=$orgId");
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    $resp = (string)curl_exec($ch);
    $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $json = json_decode($resp, true);
    if ($code === 200 && !empty($json['data']['found']) && !empty($json['data']['checksumValid'])) {
        echo "  HTTP Code: $code\n";
        echo "  [PASS] Scanner matched SSCC {$sampleSscc} -> Batch {$json['data']['drum']['batchNumber']}, Drum #{$json['data']['drum']['drumNumber']} ({$json['data']['drum']['netWeight']} kg)\n";
    } else {
        echo "  [FAIL] Scanner lookup failed: $resp\n";
        exit(1);
    }
}

// Clean up temporary test product so catalog stays clean
$pdo->prepare("DELETE FROM `products` WHERE `id` = :id")->execute([':id' => $createdId]);
echo "\n  [INFO] Cleaned up test product $testCode ($createdId) from MySQL.\n";

echo "\n========================================================\n";
echo "PRODUCT MASTER & BARCODE SCANNER VERIFICATION PASSED!\n";
echo "========================================================\n";
