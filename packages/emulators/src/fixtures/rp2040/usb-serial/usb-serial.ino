// Serial on a Pico is its USB port: what a sketch prints there, and what comes back.
int n = 0;

void setup() {
  Serial.begin(115200);
  while (!Serial) {} // until the USB port is connected
  Serial.println("usb hello");
}

void loop() {
  while (Serial.available()) {
    Serial.print("got ");
    Serial.println((char)Serial.read());
  }
  Serial.print("count ");
  Serial.println(n++);
  delay(100);
}
