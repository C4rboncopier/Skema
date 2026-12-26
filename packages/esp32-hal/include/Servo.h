// Skema HAL: Servo on any pin, as the Servo library of the ESP8266 and Uno R4 cores and the
// ESP32Servo library have it: a pulse of 0.5 to 2.5 ms every 20 ms.
// SPDX-License-Identifier: GPL-3.0-only
#pragma once
#include <Arduino.h>

#define MIN_PULSE_WIDTH 544
#define MAX_PULSE_WIDTH 2400
#define DEFAULT_PULSE_WIDTH 1500

class Servo {
public:
  uint8_t attach(int pin, int min_us = MIN_PULSE_WIDTH, int max_us = MAX_PULSE_WIDTH) {
    pin_ = pin;
    min_ = min_us;
    max_ = max_us;
    pinMode((uint8_t)pin, OUTPUT);
    send();
    return 1;
  }
  void detach() {
    if (pin_ >= 0) digitalWrite((uint8_t)pin_, LOW);
    pin_ = -1;
  }
  bool attached() const { return pin_ >= 0; }
  // Up to 200 it is an angle, above it a pulse width.
  void write(int value) {
    if (value <= 200) value = (int)map(constrain(value, 0, 180), 0, 180, min_, max_);
    writeMicroseconds(value);
  }
  void writeMicroseconds(int us) {
    us_ = constrain(us, min_, max_);
    send();
  }
  int read() const { return (int)map(us_ + 1, min_, max_, 0, 180); }
  int readMicroseconds() const { return us_; }
  void setPeriodHertz(int hz) { hz_ = hz; }

private:
  void send() {
    if (pin_ >= 0) skema_pwm_write(pin_, hz_, us_ * (double)hz_ / 1e6, 0);
  }
  int pin_ = -1;
  int min_ = MIN_PULSE_WIDTH;
  int max_ = MAX_PULSE_WIDTH;
  int us_ = DEFAULT_PULSE_WIDTH;
  int hz_ = 50;
};
