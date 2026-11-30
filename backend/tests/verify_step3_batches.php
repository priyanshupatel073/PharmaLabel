<?php
require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/../middleware/auth.php';

echo "========================================================\n";
echo "STEP 3: BATCHES & BULK DRUM WEIGHTS VERIFICATION SUITE\n";
echo "========================================================\n\n";

$pdo = getDbConnection();
$orgId = 'ORG-HARIHAR-265';

function postJson($url, $data, $headers = []) {
    $ch = curl_init($url);
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    curl_setopt($ch, CURLOPT_POST, true);
    $headers[] = 'Content-Type: application/json';
    curl_setopt($ch, CURLOPT_HTTPHEADER, $headers);
    curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($data));
    $response = curl_exec($ch);
    $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    return ['code' => $code, 'body' => json_decode($response, true), 'raw' => $response];
}

function getJson($url, $headers = []) {
    $ch = curl_init($url);
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    if (!empty($headers)) {
        curl_setopt($ch, CURLOPT_HTTPHEADER, $headers);
    }
    $response = curl_exec($ch);
    $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    return ['code' => $code, 'body' => json_decode($response, true), 'raw' => $response];
}

// 1. Authenticate Admin
$loginRes = postJson('http://127.0.0.1:8000/api/auth/login.php', [
    'email' => 'rawalakshay1188@gmail.com',
    'password' => 'Akshay@0712'
]);

if ($loginRes['code'] !== 200) {
    die("[FAIL] Authentication failed for plant admin\n");
}
$token = $loginRes['body']['data']['token'];
$authHeader = "Authorization: Bearer $token";

// TEST 1: GET Batches & Verify Auto-Seeding
echo "TEST 1: Fetch Batches and Verify Drum Arrays...\n";
$getRes = getJson("http://127.0.0.1:8000/api/batches/index.php?organization_id={$orgId}", [$authHeader]);
echo "  HTTP Code: {$getRes['code']}\n";
if ($getRes['code'] === 200 && !empty($getRes['body']['data'])) {
    $batches = $getRes['body']['data'];
    echo "  [PASS] Retrieved " . count($batches) . " batch(es).\n";
    $first = $batches[0];
    echo "  First Batch: {$first['batchNumber']} ({$first['productName']}), Drums: " . count($first['drums']) . ", Status: {$first['status']}\n";
    if (count($first['drums']) > 0) {
        $firstDrum = $first['drums'][0];
        echo "  First Drum #{$firstDrum['drumNumber']}: Net={$firstDrum['netWeight']}kg, Gross={$firstDrum['grossWeight']}kg, Tare={$firstDrum['tareWeight']}kg, SSCC={$firstDrum['sscc']}\n";
    }
} else {
    echo "  [FAIL] Failed to fetch batches: " . ($getRes['body']['message'] ?? $getRes['raw']) . "\n";
}

// TEST 2: POST Create Batch with 2-Tab Modal Data
echo "\nTEST 2: Create Batch via 2-Tab Modal with Custom Drums...\n";
$testLot = 'TEST-LOT-' . time();
$newBatchPayload = [
    'batchNumber'      => $testLot,
    'productId'        => 'prod_1',
    'productName'      => 'Paracetamol Pure API (Fine Powder)',
    'batchSizeKg'      => 750.00,
    'totalDrums'       => 30,
    'defaultNetWeight' => 25.00,
    'mfgDate'          => date('Y-m-d'),
    'expiryDate'       => date('Y-m-d', strtotime('+5 years')),
    'retestDate'       => date('Y-m-d', strtotime('+3 years')),
    'status'           => 'Pending',
    'drums'            => [
        ['drumNumber' => 1, 'netWeight' => 25.0, 'grossWeight' => 27.2, 'tareWeight' => 2.2],
        ['drumNumber' => 2, 'netWeight' => 25.0, 'grossWeight' => 27.2, 'tareWeight' => 2.2],
        ['drumNumber' => 3, 'netWeight' => 25.0, 'grossWeight' => 27.2, 'tareWeight' => 2.2],
        ['drumNumber' => 30, 'netWeight' => 18.5, 'grossWeight' => 20.7, 'tareWeight' => 2.2] // Tail drum
    ]
];

$createRes = postJson("http://127.0.0.1:8000/api/batches/index.php?action=create&organization_id={$orgId}", $newBatchPayload, [$authHeader]);
echo "  HTTP Code: {$createRes['code']}\n";
if ($createRes['code'] === 201 && !empty($createRes['body']['data']['id'])) {
    $newBatchId = $createRes['body']['data']['id'];
    echo "  [PASS] Created Batch ID: $newBatchId, Drums generated: " . count($createRes['body']['data']['drums']) . "\n";
} else {
    echo "  [FAIL] Batch creation failed: " . ($createRes['body']['message'] ?? $createRes['raw']) . "\n";
    $newBatchId = null;
}

if ($newBatchId) {
    // TEST 3: Bulk Drum Weight Fill Tool [Net] [Gross] [Fill All]
    echo "\nTEST 3: Bulk Fill All Drums with Net=24.80, Gross=27.00...\n";
    $bulkDrums = [];
    for ($d = 1; $d <= 30; $d++) {
        $bulkDrums[] = [
            'drumNumber'  => $d,
            'netWeight'   => ($d === 30) ? 17.50 : 24.80,
            'grossWeight' => ($d === 30) ? 19.70 : 27.00,
            'tareWeight'  => 2.20
        ];
    }

    $bulkRes = postJson("http://127.0.0.1:8000/api/batches/index.php?action=update_drums&organization_id={$orgId}", [
        'batch_id' => $newBatchId,
        'drums'    => $bulkDrums,
        'reason'   => 'Verified calibrated secondary tare weigh-scale bulk adjustment'
    ], [$authHeader]);

    echo "  Bulk Update HTTP Code: {$bulkRes['code']}\n";
    if ($bulkRes['code'] === 200) {
        echo "  [PASS] Bulk drum weights updated: {$bulkRes['body']['data']['updatedDrums']} drums, Total Net: {$bulkRes['body']['data']['totalNetKg']} Kg\n";
    } else {
        echo "  [FAIL] Bulk weight update failed: " . ($bulkRes['body']['message'] ?? $bulkRes['raw']) . "\n";
    }

    // TEST 4: QA Line Clearance Authorization (Electronic Signature)
    echo "\nTEST 4: QA Supervisor Line Clearance Authorization...\n";
    $authRes = postJson("http://127.0.0.1:8000/api/batches/index.php?action=authorize&organization_id={$orgId}", [
        'batch_id' => $newBatchId,
        'remarks'  => 'Line 2 inspected, packaging materials verified clean, line clearance granted'
    ], [$authHeader]);

    echo "  Authorization HTTP Code: {$authRes['code']}\n";
    if ($authRes['code'] === 200 && $authRes['body']['data']['status'] === 'In Progress') {
        echo "  [PASS] Batch authorized for printing! Status: {$authRes['body']['data']['status']}, AuthorizedBy: {$authRes['body']['data']['authorizedBy']}\n";
    } else {
        echo "  [FAIL] Authorization failed: " . ($authRes['body']['message'] ?? $authRes['raw']) . "\n";
    }

    // TEST 5: QA Batch Release Completion
    echo "\nTEST 5: QA Release Batch Completion...\n";
    $compRes = postJson("http://127.0.0.1:8000/api/batches/index.php?action=complete&organization_id={$orgId}", [
        'batch_id' => $newBatchId,
        'reason'   => 'All 30 drums serialized, inspected, and released to finished goods warehouse'
    ], [$authHeader]);

    echo "  Completion HTTP Code: {$compRes['code']}\n";
    if ($compRes['code'] === 200 && $compRes['body']['data']['status'] === 'Completed') {
        echo "  [PASS] Batch closed and completed for commercial release!\n";
    } else {
        echo "  [FAIL] Completion failed: " . ($compRes['body']['message'] ?? $compRes['raw']) . "\n";
    }

    // TEST 6: Audit Trail Verification
    echo "\nTEST 6: Verify 21 CFR Part 11 Audit Trail Entries...\n";
    $stmtAudit = $pdo->prepare("SELECT action, module, reason, new_value FROM `audit_logs` WHERE batch_ref = :batch_ref ORDER BY id DESC LIMIT 5");
    $stmtAudit->execute([':batch_ref' => $testLot]);
    $logs = $stmtAudit->fetchAll(PDO::FETCH_ASSOC);
    echo "  Found " . count($logs) . " audit log record(s) for $testLot:\n";
    foreach ($logs as $l) {
        echo "  - Action: {$l['action']} | Module: {$l['module']} | Reason: {$l['reason']}\n";
    }

    // Cleanup test batch from database
    $pdo->prepare("DELETE FROM `drums` WHERE batch_id = :id")->execute([':id' => $newBatchId]);
    $pdo->prepare("DELETE FROM `batches` WHERE id = :id")->execute([':id' => $newBatchId]);
    echo "  [INFO] Test batch $testLot cleaned up from database.\n";
}

echo "\n========================================================\n";
echo "STEP 3 BACKEND API VERIFICATION COMPLETE\n";
echo "========================================================\n";
