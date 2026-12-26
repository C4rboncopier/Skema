// ESP32-C3 SuperMini: lights its LED (on LOW) and prints what it hears on GPIO20.
void setup() {
  Serial.begin(115200);
  pinMode(LED_BUILTIN, OUTPUT);
  digitalWrite(LED_BUILTIN, HIGH);
}

void loop() {
  if (Serial.available()) digitalWrite(LED_BUILTIN, LOW);
  while (Serial.available()) Serial.write(Serial.read());
  delay(5);
}
