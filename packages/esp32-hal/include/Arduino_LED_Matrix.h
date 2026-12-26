// Skema HAL: the 12 x 8 LED matrix of the Uno R4 WiFi. A sketch that includes ArduinoGraphics.h
// can draw and write text on it: the builders then put that library on the include path.
// SPDX-License-Identifier: GPL-3.0-only
#pragma once
#include <Arduino.h>
#ifndef SKEMA_UNO_R4_WIFI
#error "Only the Uno R4 WiFi has an LED matrix."
#endif

#if __has_include("ArduinoGraphics.h")
#include <ArduinoGraphics.h>
#define MATRIX_WITH_ARDUINOGRAPHICS
#endif

#define NUM_LEDS 96
#define renderBitmap(bitmap, rows, columns) loadPixels(&(bitmap)[0][0], (rows) * (columns))
#define loadSequence(frames) loadWrapper(frames, sizeof(frames))

#ifdef MATRIX_WITH_ARDUINOGRAPHICS
// A scrolling text as frames for loadSequence; TEXT_ANIMATION_DEFINE is in TextAnimation.h.
#define endTextAnimation(scroll, anim)                                                             \
  endTextToAnimationBuffer(scroll, anim##_buf, sizeof(anim##_buf), anim##_buf_used)
#define loadTextAnimationSequence(anim) loadWrapper(anim##_buf, anim##_buf_used)

class ArduinoLEDMatrix : public ArduinoGraphics {
public:
  ArduinoLEDMatrix() : ArduinoGraphics(12, 8) {}
  void set(int x, int y, uint8_t r, uint8_t g, uint8_t b) override;
  void endText(int scroll = NO_SCROLL) override;
  void endDraw() override;
  void endTextToAnimationBuffer(int scroll, uint32_t frames[][4], uint32_t bytes, uint32_t &used);
  void textScrollSpeed(unsigned long ms = 150) override;
  int begin() override;
#else
class ArduinoLEDMatrix {
public:
  int begin();
#endif
  void on(size_t pin) { light(pin, 1); }
  void off(size_t pin) { light(pin, 0); }
  void clear();
  // 96 dots in three words, the first dot in the highest bit.
  void loadFrame(const uint32_t frame[3]);
  void loadPixels(uint8_t *dots, size_t count);
  // Frames of four words: the picture, then how long it stays in milliseconds.
  void loadWrapper(const uint32_t frames[][4], uint32_t bytes);
  void play(bool loop = false);
  bool sequenceDone();
  void autoscroll(uint32_t interval_ms) { interval_ = interval_ms; }
  void renderFrame(uint8_t index);
  void next();
  void setCallback(void (*done)(void)) { done_ = done; }

private:
  friend uint32_t skema_matrix_run();
  void light(size_t pin, uint8_t value);
  const uint32_t (*frames_)[4] = nullptr;
  uint32_t count_ = 0;
  uint32_t at_ = 0;
  uint32_t interval_ = 0;
  uint32_t dueMs_ = 0;
  bool playing_ = false;
  bool loop_ = false;
  bool finished_ = false;
  void (*done_)(void) = nullptr;
  uint8_t dots_[NUM_LEDS] = {};
#ifdef MATRIX_WITH_ARDUINOGRAPHICS
  uint8_t canvas_[8][12] = {};
  unsigned long scrollMs_ = 100;
  // Where endDraw() puts the picture instead of on the LEDs, and how many frames still fit.
  uint32_t (*capture_)[4] = nullptr;
  uint32_t captureLeft_ = 0;
#endif
};
