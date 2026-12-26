// Skema HAL: room for a scrolling text that plays while the sketch goes on (Uno R4 WiFi).
// SPDX-License-Identifier: GPL-3.0-only
#pragma once
#define TEXT_ANIMATION_DEFINE(anim, frames)                                                        \
  uint32_t anim##_buf[frames][4];                                                                  \
  uint32_t anim##_buf_used;
