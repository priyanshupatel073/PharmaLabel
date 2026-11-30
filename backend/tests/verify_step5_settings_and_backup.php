<?php
/**
 * ============================================================================
 * STEP 5: COMPANY, PRINTER & BACKUP SETTINGS PRODUCTION VERIFICATION SUITE
 * ============================================================================
 */

declare(strict_types=1);

require_once __DIR__ . '/../config/database.php';

$pdo = getDbConnection();
$orgId = 'ORG-HARIHAR-265';

echo "========================================================\n";
echo "STEP 5: COMPANY, PRINTER & BACKUP VERIFICATION SUITE\n";
echo "========================================================\n\n";

// Helper: Login to obtain real token
function getAuthToken(): string {
    $ch = curl_init('http://localhost:5173/api/auth/login.php');
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    curl_setopt($ch, CURLOPT_POST, true);
    curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode([
        'email'           => 'rawalakshay1188@gmail.com',
        'password'        => 'Akshay@0712',
        'organization_id' => 'ORG-HARIHAR-265'
    ]));
    curl_setopt($ch, CURLOPT_HTTPHEADER, ['Content-Type: application/json']);
    $resp = curl_exec($ch);
    $data = json_decode($resp, true);
    return $data['data']['token'] ?? '';
}

$token = getAuthToken();
if (empty($token)) {
    echo "  [FAIL] Failed to authenticate Plant Admin to obtain bearer token.\n";
    exit(1);
}

// -----------------------------------------------------------------------------
// TEST 1: GET /api/company/settings.php
// -----------------------------------------------------------------------------
echo "TEST 1: Fetch Company and Printer Settings...\n";
$ch = curl_init("http://localhost:5173/api/company/settings.php?organization_id=$orgId");
curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
curl_setopt($ch, CURLOPT_HTTPHEADER, ["Authorization: Bearer $token"]);
$resp = curl_exec($ch);
$code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
$json = json_decode($resp, true);

if ($code === 200 && !empty($json['success']) && !empty($json['data']['companyName'])) {
    echo "  HTTP Code: $code\n";
    echo "  [PASS] Company Settings Retrieved Successfully!\n";
    echo "         Company: {$json['data']['companyName']}\n";
    echo "         GS1 Prefix: {$json['data']['gs1CompanyPrefix']} · Ext: {$json['data']['extensionDigit']}\n";
    echo "         Printer: {$json['data']['printerName']} · Dimension: {$json['data']['defaultLabelDimension']}\n";
    echo "         Label Mode: {$json['data']['labelMode']} · Density: {$json['data']['printDensity']}\n";
} else {
    echo "  [FAIL] Unable to fetch company settings: $resp\n";
    exit(1);
}

// -----------------------------------------------------------------------------
// TEST 2: POST /api/company/settings.php?action=test_print
// -----------------------------------------------------------------------------
echo "\nTEST 2: Trigger Calibration Test Print & Verify Audit Log...\n";
$ch = curl_init("http://localhost:5173/api/company/settings.php?action=test_print&organization_id=$orgId");
curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
curl_setopt($ch, CURLOPT_POST, true);
curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode([
    'printerName'  => 'Zebra ZT411 Industrial (Thermal 300DPI - Line 01)',
    'dimension'    => '4x6',
    'labelMode'    => 'full',
    'printDensity' => 16,
    'reason'       => 'Automated verification test of packaging line thermal printer'
]));
curl_setopt($ch, CURLOPT_HTTPHEADER, [
    'Content-Type: application/json',
    "Authorization: Bearer $token"
]);
$resp = curl_exec($ch);
$code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
$json = json_decode($resp, true);

if ($code === 200 && !empty($json['success'])) {
    echo "  HTTP Code: $code\n";
    echo "  [PASS] Test Print Spooled: {$json['data']['printer']}\n";

    // Verify Audit Log
    $stmtAudit = $pdo->prepare("SELECT action, new_value, reason FROM audit_logs WHERE action = 'TEST_CALIBRATION_PRINT' ORDER BY id DESC LIMIT 1");
    $stmtAudit->execute();
    $audit = $stmtAudit->fetch(PDO::FETCH_ASSOC);
    if ($audit) {
        echo "  [PASS] 21 CFR Part 11 Audit Trail Recorded:\n";
        echo "         Action: {$audit['action']}\n";
        echo "         Value:  {$audit['new_value']}\n";
    } else {
        echo "  [FAIL] Audit log entry for TEST_CALIBRATION_PRINT not found in MySQL!\n";
        exit(1);
    }
} else {
    echo "  [FAIL] Test print call failed: $resp\n";
    exit(1);
}

// -----------------------------------------------------------------------------
// TEST 3: POST /api/company/settings.php (Update Configuration)
// -----------------------------------------------------------------------------
echo "\nTEST 3: Save Updated Company & Printer Configuration with Mandatory Reason...\n";
$ch = curl_init("http://localhost:5173/api/company/settings.php?organization_id=$orgId");
curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
curl_setopt($ch, CURLOPT_POST, true);
curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode([
    'companyName'            => 'Harihar Pharma Pvt. Ltd',
    'address'                => 'Plot No. 42, GIDC Industrial Estate, Ankleshwar, Gujarat - 393002',
    'mfgLicenseNumber'       => 'G/25/1842-A (Form 25 / Form 28)',
    'gstNumber'              => '24AAACH1234F1Z8',
    'email'                  => 'regulatory@hariharpharma.com',
    'gs1CompanyPrefix'       => '874544',
    'extensionDigit'         => '1',
    'nextSerialReference'    => 105,
    'printerName'            => 'Zebra ZT411 Industrial (Thermal 300DPI - Line 01)',
    'defaultLabelDimension'  => '4x6',
    'labelMode'              => 'full',
    'printDensity'           => 18,
    'printSpeed'             => 6,
    'outputFolderPath'       => 'C:\\PharmaLabel\\PrintedLabels',
    'reason'                 => 'Updated printer darkness density to 18 and synced next serial counter'
]));
curl_setopt($ch, CURLOPT_HTTPHEADER, [
    'Content-Type: application/json',
    "Authorization: Bearer $token"
]);
$resp = curl_exec($ch);
$code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
$json = json_decode($resp, true);

if ($code === 200 && !empty($json['success'])) {
    echo "  HTTP Code: $code\n";
    echo "  [PASS] Configuration Saved to Database!\n";
    echo "         Density: {$json['data']['printDensity']} · Next Serial: {$json['data']['nextSerialReference']}\n";

    // Verify MySQL persistence
    $stmtCheck = $pdo->prepare("SELECT print_density, next_serial_reference FROM company_settings WHERE organization_id = :org_id");
    $stmtCheck->execute([':org_id' => $orgId]);
    $dbRow = $stmtCheck->fetch(PDO::FETCH_ASSOC);
    if ((int)$dbRow['print_density'] === 18 && (int)$dbRow['next_serial_reference'] === 105) {
        echo "  [PASS] MySQL table `company_settings` persistence confirmed!\n";
    } else {
        echo "  [FAIL] MySQL record did not reflect updated values!\n";
        exit(1);
    }
} else {
    echo "  [FAIL] Failed to save settings: $resp\n";
    exit(1);
}

// -----------------------------------------------------------------------------
// TEST 4: GET /api/backup/index.php?action=status
// -----------------------------------------------------------------------------
echo "\nTEST 4: Retrieve Backup Engine Status & Machine ID...\n";
$ch = curl_init("http://localhost:5173/api/backup/index.php?action=status&organization_id=$orgId");
curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
curl_setopt($ch, CURLOPT_HTTPHEADER, ["Authorization: Bearer $token"]);
$resp = curl_exec($ch);
$code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
$json = json_decode($resp, true);

if ($code === 200 && !empty($json['success']) && !empty($json['data']['machineId'])) {
    echo "  HTTP Code: $code\n";
    echo "  [PASS] Backup Status Retrieved!\n";
    echo "         Machine ID: {$json['data']['machineId']}\n";
    echo "         Scheduled Time: {$json['data']['autoBackupTime']} IST\n";
    echo "         Retention: {$json['data']['retentionDays']} days\n";
} else {
    echo "  [FAIL] Backup status fetch failed: $resp\n";
    exit(1);
}

// -----------------------------------------------------------------------------
// TEST 5: POST /api/backup/index.php?action=backup_now (Cryptographic Dump)
// -----------------------------------------------------------------------------
echo "\nTEST 5: Generate Cryptographic SHA-256 Safety Backup Dump...\n";
$ch = curl_init("http://localhost:5173/api/backup/index.php?action=backup_now&organization_id=$orgId");
curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
curl_setopt($ch, CURLOPT_POST, true);
curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode([
    'reason' => 'Annual regulatory compliance disaster recovery snapshot'
]));
curl_setopt($ch, CURLOPT_HTTPHEADER, [
    'Content-Type: application/json',
    "Authorization: Bearer $token"
]);
$resp = curl_exec($ch);
$code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
$json = json_decode($resp, true);

if ($code === 200 && !empty($json['success']) && !empty($json['data']['checksum'])) {
    echo "  HTTP Code: $code\n";
    echo "  [PASS] Backup Archive Generated!\n";
    echo "         Filename: {$json['data']['filename']}\n";
    echo "         Checksum: {$json['data']['checksum']}\n";
    echo "         Batches: {$json['data']['stats']['batches']} · Drums: {$json['data']['stats']['drums']} · Audit Logs: {$json['data']['stats']['auditLogs']}\n";

    // Verify Audit log entry
    $stmtAudit = $pdo->prepare("SELECT action, new_value, reason FROM audit_logs WHERE action = 'MANUAL_DATABASE_BACKUP_COMPLETED' ORDER BY id DESC LIMIT 1");
    $stmtAudit->execute();
    $audit = $stmtAudit->fetch(PDO::FETCH_ASSOC);
    if ($audit) {
        echo "  [PASS] 21 CFR Part 11 Audit Trail Recorded:\n";
        echo "         {$audit['action']} -> {$audit['new_value']}\n";
    } else {
        echo "  [FAIL] Audit log entry for MANUAL_DATABASE_BACKUP_COMPLETED not found!\n";
        exit(1);
    }
} else {
    echo "  [FAIL] Failed to generate safety backup: $resp\n";
    exit(1);
}

// -----------------------------------------------------------------------------
// TEST 6: GET /api/backup/index.php?action=export_monthly_csv
// -----------------------------------------------------------------------------
echo "\nTEST 6: Export Monthly Serialization CSV Archive (2026-11)...\n";
$ch = curl_init("http://localhost:5173/api/backup/index.php?action=export_monthly_csv&month=2026-11&organization_id=$orgId");
curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
curl_setopt($ch, CURLOPT_HTTPHEADER, ["Authorization: Bearer $token"]);
$resp = curl_exec($ch);
$code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
$json = json_decode($resp, true);

if ($code === 200 && !empty($json['success']) && isset($json['data']['csv'])) {
    echo "  HTTP Code: $code\n";
    echo "  [PASS] Monthly Serialization CSV Exported!\n";
    echo "         Filename: {$json['data']['filename']}\n";
    echo "         Record Rows: {$json['data']['records']}\n";
    $firstLine = strtok($json['data']['csv'], "\r\n");
    echo "         Header: $firstLine\n";
} else {
    echo "  [FAIL] Failed to export monthly CSV: $resp\n";
    exit(1);
}

// -----------------------------------------------------------------------------
// TEST 7: POST /api/backup/index.php?action=save_schedule
// -----------------------------------------------------------------------------
echo "\nTEST 7: Save Automated Backup Schedule Parameters...\n";
$ch = curl_init("http://localhost:5173/api/backup/index.php?action=save_schedule&organization_id=$orgId");
curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
curl_setopt($ch, CURLOPT_POST, true);
curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode([
    'autoBackupEnabled'       => true,
    'autoBackupTime'          => '23:30',
    'autoBackupRetentionDays' => 1825,
    'backupFolderPath'        => 'C:\\PharmaLabel\\Backups\\Archive',
    'organizeByBatch'         => true,
    'reason'                  => 'Configured 5-year GxP retention schedule for packaging audit inspection'
]));
curl_setopt($ch, CURLOPT_HTTPHEADER, [
    'Content-Type: application/json',
    "Authorization: Bearer $token"
]);
$resp = curl_exec($ch);
$code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
$json = json_decode($resp, true);

if ($code === 200 && !empty($json['success'])) {
    echo "  HTTP Code: $code\n";
    echo "  [PASS] Schedule Parameters Saved:\n";
    echo "         Time: {$json['data']['autoBackupTime']} · Retention: {$json['data']['autoBackupRetentionDays']} days\n";
    echo "         Path: {$json['data']['backupFolderPath']}\n";
} else {
    echo "  [FAIL] Failed to save backup schedule: $resp\n";
    exit(1);
}

echo "\n========================================================\n";
echo "STEP 5 VERIFICATION COMPLETE: ALL 7 TEST SUITES PASSED!\n";
echo "========================================================\n";
