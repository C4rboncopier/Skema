// Skema HAL: the Arduino core's base class of the TCP servers that libraries bring.
// SPDX-License-Identifier: GPL-3.0-only
#pragma once
#include "Print.h"

class Server : public Print {
public:
  virtual void begin() = 0;
};
