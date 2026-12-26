// The DAC of the Uno R4 on A0: 2.5 V, 1 V, then an ordinary HIGH. A1 and D2 are wired to it.
void report() {
  delay(100);
  Serial.print(analogRead(A1));
  Serial.print(" ");
  Serial.println(digitalRead(2));
}
void setup() {
  Serial.begin(115200);
  pinMode(2, INPUT);
  analogWriteResolution(12);
  analogWrite(DAC, 2048);
  report();
  analogWrite(DAC, 819);
  report();
  digitalWrite(DAC, HIGH);
  report();
}
void loop() { delay(100); }
