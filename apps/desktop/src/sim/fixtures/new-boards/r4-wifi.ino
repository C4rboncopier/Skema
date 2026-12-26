// Uno R4 WiFi: shows on its matrix that serial bytes arrive on pin 0, and passes them on from pin 1.
#include <Arduino_LED_Matrix.h>

ArduinoLEDMatrix matrix;
const uint32_t none[] = {0, 0, 0};
const uint32_t all[] = {0xffffffff, 0xffffffff, 0xffffffff};

void setup() {
  Serial.begin(115200);
  Serial1.begin(115200);
  matrix.begin();
  matrix.loadFrame(none);
  Serial.println(analogRead(A0));
}

void loop() {
  while (Serial1.available()) {
    Serial1.write(Serial1.read());
    matrix.loadFrame(all);
  }
  delay(5);
}
