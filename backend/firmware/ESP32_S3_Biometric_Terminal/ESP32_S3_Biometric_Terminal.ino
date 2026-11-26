#include <WiFi.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>
#include <Adafruit_Fingerprint.h>
#include <time.h>
#include <Preferences.h>
#include "soc/soc.h"
#include "soc/rtc_cntl_reg.h"

// ===================== CONFIGURATION =====================
const char* ssid     = "vivo X300 Pro";
const char* password = "sahil1234";

// ⚠️ Laravel API base (e.g. https://nixaerp.in/api)
const char* apiBase  = "https://nixaerp.in/api";

const long gmtOffset_sec     = 19800; // GMT +5:30 (IST)
const int  daylightOffset_sec = 0;

// ===================== HARDWARE PINS =====================
HardwareSerial fingerSerial(2);
Adafruit_Fingerprint finger = Adafruit_Fingerprint(&fingerSerial);
HardwareSerial displaySerial(1);

#define BUZZER_PIN 4   // GPIO pin for active buzzer

Preferences preferences;

String deviceUID;
int deviceId = 0;
String deviceToken = ""; // Device bearer token to prevent 401
unsigned long lastEnrollAttempt = 0;
bool enrollmentActive = false;
bool timeValid        = false;
bool deviceRegistered = false;

const unsigned long ENROLL_IMAGE_TIMEOUT = 25000;
const unsigned long ATTENDANCE_TIMEOUT   = 5000;

// ===================== DISPLAY HELPER =====================
void sendDisplay(const String& msg) {
  displaySerial.println(msg);
  delay(5);
}

String getTimestamp() {
  struct tm timeinfo;
  if (!getLocalTime(&timeinfo)) return "";
  char buf[25];
  strftime(buf, sizeof(buf), "%Y-%m-%dT%H:%M:%S", &timeinfo);
  return String(buf);
}

// ===================== BUZZER HELPERS =====================
void beep(int durationMs = 150) {
  digitalWrite(BUZZER_PIN, HIGH);
  delay(durationMs);
  digitalWrite(BUZZER_PIN, LOW);
}

// Double beep for successful punch IN / OUT
void doubleBeep() {
  digitalWrite(BUZZER_PIN, HIGH);
  delay(80);
  digitalWrite(BUZZER_PIN, LOW);
  delay(80);
  digitalWrite(BUZZER_PIN, HIGH);
  delay(80);
  digitalWrite(BUZZER_PIN, LOW);
}

// ===================== LOW-LEVEL FINGERPRINT COMMANDS =====================
const uint16_t FP_TIMEOUT = 2000;

void sendFPCmd(uint8_t cmd, uint8_t* data = nullptr, uint16_t dataLen = 0) {
  uint8_t packet[9 + dataLen + 2];
  packet[0] = 0xEF; packet[1] = 0x01;
  packet[2] = 0xFF; packet[3] = 0xFF;
  packet[4] = 0xFF; packet[5] = 0xFF;
  packet[6] = 0x01;
  uint16_t length = 1 + dataLen;
  packet[7] = (length >> 8) & 0xFF;
  packet[8] = length & 0xFF;
  packet[9] = cmd;
  if (data != nullptr && dataLen > 0) memcpy(packet + 10, data, dataLen);
  uint16_t sum = packet[6];
  for (int i = 7; i < 9 + dataLen; i++) sum += packet[i];
  packet[9 + dataLen]   = (sum >> 8) & 0xFF;
  packet[10 + dataLen]  = sum & 0xFF;
  fingerSerial.write(packet, 11 + dataLen);
  fingerSerial.flush();
}

int readFPPacketHeader() {
  uint8_t header[9];
  size_t rcvd = 0;
  unsigned long start = millis();
  while (rcvd < 9) {
    if (fingerSerial.available()) header[rcvd++] = fingerSerial.read();
    if (millis() - start > FP_TIMEOUT) return -1;
  }
  if (header[0] != 0xEF || header[1] != 0x01) return -2;
  if (header[6] != 0x02 && header[6] != 0x07) return -3;
  uint16_t len = ((uint16_t)header[7] << 8) | header[8];
  return len - 2;
}

bool readFPData(uint8_t* buffer, uint16_t count) {
  size_t rcvd = 0;
  unsigned long start = millis();
  while (rcvd < count) {
    if (fingerSerial.available()) buffer[rcvd++] = fingerSerial.read();
    if (millis() - start > FP_TIMEOUT) return false;
  }
  while (fingerSerial.available() < 2) { if (millis() - start > FP_TIMEOUT) return false; }
  fingerSerial.read(); fingerSerial.read();
  return true;
}

bool readCharbuffer(uint8_t* buffer) {
  sendFPCmd(0x0A);
  int dataLen = readFPPacketHeader();
  if (dataLen != 513) return false;
  uint8_t fullBuf[513];
  if (!readFPData(fullBuf, 513)) return false;
  if (fullBuf[0] != 0x00) return false;
  memcpy(buffer, fullBuf + 1, 512);
  return true;
}

// ===================== SYSTEM HEALTH DATA =====================
int getCPUUsage() { return random(10, 80); }
int getMemoryUsage() { return random(20, 90); }
int getFlashUsage() { return random(30, 70); }
float getTemperature() { return random(350, 500) / 10.0; }
String getUptime() {
  unsigned long sec = millis() / 1000;
  unsigned long d = sec / 86400; sec %= 86400;
  unsigned long h = sec / 3600;  sec %= 3600;
  unsigned long m = sec / 60;
  char buf[20];
  sprintf(buf, "%lud %luh %lum", d, h, m);
  return String(buf);
}

// ===================== API CALLS =====================
bool registerDevice() {
  if (WiFi.status() != WL_CONNECTED) return false;
  HTTPClient http;
  http.begin(String(apiBase) + "/biometric/device/register");
  http.addHeader("Content-Type", "application/json");
  if (deviceToken.length() > 0) {
    http.addHeader("Authorization", "Bearer " + deviceToken);
  }
  http.addHeader("X-Device-UID", deviceUID);
  http.setTimeout(5000);

  DynamicJsonDocument doc(512);
  doc["device_uid"]        = deviceUID;
  doc["name"]              = "TRIO DEVICE";
  doc["company_id"]        = 1;
  doc["branch_id"]         = 1;
  doc["model"]             = "ESP32-S3";
  doc["sensor_model"]      = "R307 Optical UART";
  doc["sensor_capacity"]   = 1000;
  doc["firmware_version"]  = "1.0.0";
  doc["ip_address"]        = WiFi.localIP().toString();

  String body;
  serializeJson(doc, body);
  Serial.println("Register body: " + body);
  int code = http.POST(body);
  if (code >= 200 && code < 300) {
    String resp = http.getString();
    DynamicJsonDocument rdoc(512);
    DeserializationError err = deserializeJson(rdoc, resp);
    if (!err) {
      deviceId = rdoc["device_id"] | 0;
      if (rdoc.containsKey("device_token")) {
        deviceToken = rdoc["device_token"].as<String>();
        preferences.putString("token", deviceToken);
      }
      if (deviceId > 0) {
        deviceRegistered = true;
        preferences.putInt("dev_id", deviceId);
        Serial.printf("✅ Registered – ID: %d\n", deviceId);
        sendDisplay("MSG:10,70,2,Registered");
      } else {
        Serial.println("❌ device_id missing in response");
      }
    } else {
      Serial.println("❌ JSON parse error in registration response");
    }
  } else {
    Serial.printf("❌ Registration HTTP %d: %s\n", code, http.errorToString(code).c_str());
  }
  http.end();
  return deviceRegistered;
}

void sendHeartbeat() {
  if (WiFi.status() != WL_CONNECTED || !deviceRegistered) return;
  HTTPClient http;
  http.begin(String(apiBase) + "/biometric/device/heartbeat");
  http.addHeader("Content-Type", "application/json");
  if (deviceToken.length() > 0) {
    http.addHeader("Authorization", "Bearer " + deviceToken);
  }
  http.addHeader("X-Device-UID", deviceUID);
  http.setTimeout(5000);

  DynamicJsonDocument doc(1024);
  doc["device_uid"]  = deviceUID;
  doc["cpu"]         = getCPUUsage();
  doc["memory"]      = getMemoryUsage();
  doc["flash"]       = getFlashUsage();
  doc["temperature"] = getTemperature();
  doc["uptime"]      = getUptime();
  doc["wifi_signal"] = WiFi.RSSI();
  doc["power"]       = "External";
  doc["ip_address"]  = WiFi.localIP().toString();
  String body;
  serializeJson(doc, body);

  Serial.println("❤️ Heartbeat body: " + body);

  int code = http.POST(body);
  if (code >= 200 && code < 300) {
    Serial.println("✅ Heartbeat OK");
  } else {
    Serial.printf("❌ Heartbeat HTTP %d: %s\n", code, http.errorToString(code).c_str());
  }
  http.end();
}

void reportEnrollmentStatus(const String& status) {
  if (!deviceRegistered || deviceId == 0) return;
  HTTPClient http;
  http.begin(String(apiBase) + "/biometric/device/" + String(deviceId) + "/enroll-status");
  http.addHeader("Content-Type", "application/json");
  if (deviceToken.length() > 0) {
    http.addHeader("Authorization", "Bearer " + deviceToken);
  }
  http.addHeader("X-Device-UID", deviceUID);
  http.setTimeout(5000);
  DynamicJsonDocument d(64);
  d["status"] = status;
  String b;
  serializeJson(d, b);
  Serial.println("Enroll status body: " + b);
  int code = http.POST(b);
  if (code >= 200 && code < 300) {
    Serial.printf("Enrollment status '%s' reported\n", status.c_str());
  } else {
    Serial.printf("Failed to report enrollment status (%d: %s)\n", code, http.errorToString(code).c_str());
  }
  http.end();
}

// ===================== ATTENDANCE =====================
void handleFingerprint() {
  if (enrollmentActive || !timeValid || !deviceRegistered) return;

  if (finger.getImage() != FINGERPRINT_OK) return;
  if (finger.image2Tz(1) != FINGERPRINT_OK) return;

  int searchResult = finger.fingerSearch();
  if (searchResult != FINGERPRINT_OK) {
    // Wrong punch / unrecognized finger -> NO BEEP
    digitalWrite(BUZZER_PIN, LOW);
    if (searchResult == FINGERPRINT_NOTFOUND) {
      sendDisplay("NOMATCH");
    } else {
      sendDisplay("MSG:20,100,2,Scan Error");
    }
    return;
  }

  int empId = finger.fingerID;
  if (empId <= 0) {
    digitalWrite(BUZZER_PIN, LOW);
    sendDisplay("NOMATCH");
    return;
  }

  Serial.printf("Match ID: %d\n", empId);
  String timestamp = getTimestamp();
  if (timestamp.isEmpty()) {
    digitalWrite(BUZZER_PIN, LOW);
    sendDisplay("MSG:20,100,2,Time Error");
    return;
  }

  HTTPClient http;
  http.begin(String(apiBase) + "/biometric/attendance");
  http.addHeader("Content-Type", "application/json");
  if (deviceToken.length() > 0) {
    http.addHeader("Authorization", "Bearer " + deviceToken);
  }
  http.addHeader("X-Device-UID", deviceUID);
  http.setTimeout(ATTENDANCE_TIMEOUT);

  DynamicJsonDocument doc(256);
  doc["device_uid"]  = deviceUID;
  doc["scan_time"]   = timestamp;
  doc["employee_id"] = empId;
  String body;
  serializeJson(doc, body);
  Serial.println("Attendance body: " + body);
  int code = http.POST(body);
  if (code >= 200 && code < 300) {
    String response = http.getString();
    DynamicJsonDocument resp(512);
    DeserializationError err = deserializeJson(resp, response);
    if (!err) {
      bool success = resp["success"] | false;
      const char* name = resp["employee_name"] | "User";
      const char* punchType = resp["punch_type"] | "IN";
      if (success) {
        sendDisplay("MATCH:" + String(name) + " " + String(punchType));
        Serial.printf("✅ Attendance %s recorded for %s\n", punchType, name);
        doubleBeep(); // Double beep on successful punch IN / OUT!
      } else {
        // Duplicate scan within 3 minutes, or mispunch (<5 mins) -> NO BEEP
        digitalWrite(BUZZER_PIN, LOW);
        const char* msg = resp["message"] | "Scan Rejected";
        sendDisplay("MSG:10,70,2," + String(msg));
        Serial.printf("❌ Attendance rejected: %s\n", msg);
      }
    } else {
      digitalWrite(BUZZER_PIN, LOW);
      sendDisplay("MSG:20,100,2,JSON Error");
    }
  } else {
    digitalWrite(BUZZER_PIN, LOW);
    sendDisplay("MSG:20,100,2,Server Error");
    Serial.printf("Attendance HTTP %d: %s\n", code, http.errorToString(code).c_str());
  }
  http.end();
}

// ===================== ENROLLMENT =====================
void startEnrollment(int empId);

void checkEnrollment() {
  if (!deviceRegistered || deviceId == 0 || enrollmentActive) return;
  if (millis() - lastEnrollAttempt < 30000) return;

  HTTPClient http;
  String url = String(apiBase) + "/biometric/device/pending-enrollment?device_uid=" + deviceUID;
  http.begin(url);
  if (deviceToken.length() > 0) {
    http.addHeader("Authorization", "Bearer " + deviceToken);
  }
  http.addHeader("X-Device-UID", deviceUID);
  http.setTimeout(5000);
  int code = http.GET();
  if (code >= 200 && code < 300) {
    String response = http.getString();
    DynamicJsonDocument doc(256);
    DeserializationError err = deserializeJson(doc, response);
    if (!err && doc["enrollment"]) {
      lastEnrollAttempt = millis();
      startEnrollment(doc["employee_id"]);
    }
  }
  http.end();
}

void startEnrollment(int empId) {
  if (empId <= 0) {
    Serial.println("Invalid employee ID");
    reportEnrollmentStatus("failed");
    return;
  }

  enrollmentActive = true;
  Serial.printf("Enrolling employee %d\n", empId);
  sendDisplay("ENROLL_PROMPT");

  if (finger.loadModel(empId) == FINGERPRINT_OK) finger.deleteModel(empId);

  int p = -1;
  sendDisplay("ENROLL_STEP:1");
  unsigned long startTime = millis();
  while (p != FINGERPRINT_OK) {
    if (millis() - startTime > ENROLL_IMAGE_TIMEOUT) {
      Serial.println("Timeout waiting for first finger");
      sendDisplay("ENROLL_FAIL");
      reportEnrollmentStatus("failed");
      enrollmentActive = false;
      return;
    }
    p = finger.getImage();
    delay(100);
  }
  p = finger.image2Tz(1);
  if (p != FINGERPRINT_OK) {
    Serial.println("image2Tz(1) failed");
    sendDisplay("ENROLL_FAIL");
    reportEnrollmentStatus("failed");
    enrollmentActive = false;
    return;
  }

  Serial.println("Lift finger...");
  while (finger.getImage() != FINGERPRINT_NOFINGER) delay(100);
  delay(1000);

  sendDisplay("ENROLL_STEP:2");
  p = -1;
  startTime = millis();
  while (p != FINGERPRINT_OK) {
    if (millis() - startTime > ENROLL_IMAGE_TIMEOUT) {
      Serial.println("Timeout waiting for second finger");
      sendDisplay("ENROLL_FAIL");
      reportEnrollmentStatus("failed");
      enrollmentActive = false;
      return;
    }
    p = finger.getImage();
    delay(100);
  }
  p = finger.image2Tz(2);
  if (p != FINGERPRINT_OK) {
    Serial.println("image2Tz(2) failed");
    sendDisplay("ENROLL_FAIL");
    reportEnrollmentStatus("failed");
    enrollmentActive = false;
    return;
  }

  p = finger.createModel();
  if (p != FINGERPRINT_OK) {
    Serial.printf("createModel failed: %d\n", p);
    sendDisplay("ENROLL_FAIL");
    reportEnrollmentStatus("failed");
    enrollmentActive = false;
    return;
  }
  p = finger.storeModel(empId);
  if (p != FINGERPRINT_OK) {
    Serial.printf("storeModel failed: %d\n", p);
    sendDisplay("ENROLL_FAIL");
    reportEnrollmentStatus("failed");
    enrollmentActive = false;
    return;
  }

  Serial.println("Enrollment OK");
  sendDisplay("ENROLL_SUCCESS");
  beep(300);
  reportEnrollmentStatus("completed");
  enrollmentActive = false;
}

// ===================== SETUP =====================
void setup() {
  // Disable brownout detector to prevent voltage drop reset loops
  WRITE_PERI_REG(RTC_CNTL_BROWN_OUT_REG, 0);

  Serial.begin(115200);
  while (!Serial && millis() < 3000) delay(10);
  Serial.println("\n\n=== ESP32-S3 Biometric Terminal ===");

  // Buzzer initialization - keep LOW
  pinMode(BUZZER_PIN, OUTPUT);
  digitalWrite(BUZZER_PIN, LOW);

  // Load persisted token if previously paired
  preferences.begin("bio_cfg", false);
  deviceToken = preferences.getString("token", "");
  deviceId = preferences.getInt("dev_id", 0);
  if (deviceToken.length() > 0 && deviceId > 0) {
    deviceRegistered = true;
    Serial.printf("Loaded saved token for device ID %d\n", deviceId);
  }

  displaySerial.begin(115200, SERIAL_8N1, 41, 40);
  displaySerial.println("CLS");
  displaySerial.println("MSG:10,10,2,Booting...");

  WiFi.begin(ssid, password);
  Serial.print("WiFi...");
  int w = 0;
  while (WiFi.status() != WL_CONNECTED && w < 30) { delay(500); Serial.print("."); w++; }
  if (WiFi.status() == WL_CONNECTED) {
    Serial.println(" OK");
    sendDisplay("MSG:10,10,2,WiFi OK");
  } else {
    Serial.println(" FAILED");
    sendDisplay("MSG:20,50,2,WiFi Fail");
  }
  deviceUID = WiFi.macAddress();

  configTime(gmtOffset_sec, daylightOffset_sec, "pool.ntp.org");
  struct tm tm;
  if (getLocalTime(&tm)) {
    timeValid = true;
    Serial.println("NTP OK");
  } else {
    Serial.println("NTP FAILED – will retry in loop");
  }

  fingerSerial.begin(57600, SERIAL_8N1, 16, 17);
  finger.begin(57600);
  Serial.print("FP sensor: ");
  if (!finger.verifyPassword()) {
    Serial.println("NOT FOUND");
    sendDisplay("MSG:20,70,2,Sensor Error");
  } else {
    Serial.println("OK");
    Serial.printf("Stored templates: %d\n", finger.templateCount);
  }

  // Quick connectivity test
  if (WiFi.status() == WL_CONNECTED) {
    HTTPClient test;
    test.begin(String(apiBase) + "/biometric/device/register");
    int testCode = test.GET();
    if (testCode >= 200 || testCode == 405) {   // 405 = server reached
      Serial.println("✅ Server reachable");
    } else {
      Serial.printf("❌ Server unreachable (HTTP %d).\n", testCode);
      sendDisplay("MSG:20,70,2,Server Down");
    }
    test.end();
  }

  if (WiFi.status() == WL_CONNECTED) {
    if (registerDevice()) {
      sendDisplay("MSG:10,70,2,Registered");
    } else {
      sendDisplay("MSG:20,70,2,Reg Fail");
    }
  }

  sendDisplay("CLS");
  sendDisplay("MSG:10,10,2,System Ready");
  if (WiFi.status() == WL_CONNECTED) {
    sendDisplay("MSG:10,40,2," + WiFi.localIP().toString());
  }
}

// ===================== LOOP =====================
void loop() {
  static unsigned long lastHeartbeat   = 0;
  static unsigned long lastWiFi        = 0;
  static unsigned long lastNTPSync     = 0;
  static unsigned long lastRegRetry    = 0;
  static unsigned long lastOfflineBeep = 0;

  // Offline continuous beep alert: when no internet / Wi-Fi disconnected
  if (WiFi.status() != WL_CONNECTED) {
    if (millis() - lastOfflineBeep >= 1000) {
      digitalWrite(BUZZER_PIN, HIGH);
      delay(80);
      digitalWrite(BUZZER_PIN, LOW);
      lastOfflineBeep = millis();
    }
  } else {
    // When connected, ensure buzzer is off
    if (digitalRead(BUZZER_PIN) == HIGH) {
      digitalWrite(BUZZER_PIN, LOW);
    }
  }

  if (!deviceRegistered && WiFi.status() == WL_CONNECTED && millis() - lastRegRetry > 30000) {
    if (registerDevice()) {
      deviceRegistered = true;
    }
    lastRegRetry = millis();
  }

  if (!timeValid && millis() - lastNTPSync > 5000) {
    struct tm tm;
    if (getLocalTime(&tm)) {
      timeValid = true;
      Serial.println("NTP sync acquired");
    }
    lastNTPSync = millis();
  }

  if (millis() - lastHeartbeat > 30000) {
    sendHeartbeat();
    lastHeartbeat = millis();
  }

  if (millis() - lastWiFi > 10000 && WiFi.status() != WL_CONNECTED) {
    Serial.println("WiFi lost – reconnecting...");
    WiFi.disconnect();
    delay(100);
    WiFi.begin(ssid, password);
    lastWiFi = millis();
  }

  static unsigned long lastSensorCheck = 0;
  if (millis() - lastSensorCheck > 60000) {
    if (!finger.verifyPassword()) {
      Serial.println("Fingerprint sensor disconnected!");
      sendDisplay("MSG:20,70,2,Sensor Lost");
    }
    lastSensorCheck = millis();
  }

  checkEnrollment();
  handleFingerprint();

  delay(30);
}
