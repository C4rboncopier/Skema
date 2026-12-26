// The colour LED of the ESP32-S3-DevKitC-1: orange, then plain on, then off.
void setup() {
  pinMode(LED_BUILTIN, OUTPUT);
  rgbLedWrite(RGB_BUILTIN, 128, 64, 0);
  delay(100);
  digitalWrite(LED_BUILTIN, HIGH);
  delay(100);
  rgbLedWrite(RGB_BUILTIN, 0, 0, 0);
}
void loop() { delay(100); }
