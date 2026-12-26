// Skema HAL: ESP32Servo.h is the same Servo; there are no timers to hand out.
// SPDX-License-Identifier: GPL-3.0-only
#pragma once
#include <Servo.h>

class ESP32PWM {
public:
  static void allocateTimer(int) {}
};
