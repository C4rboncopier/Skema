// Skema ESP32 HAL: the Arduino core API for sketches compiled to WebAssembly (ADR-046).
// Behavioural fidelity: pins, time, Serial, Wire, Wi-Fi, MQTT and HTTP behave like
// Arduino-ESP32; registers, FreeRTOS and the second core are not modelled.
// SPDX-License-Identifier: GPL-3.0-only
#pragma once

#include <ctype.h>
#include <math.h>
#include <stdarg.h>
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "skema_host.h"

typedef uint8_t byte;
typedef bool boolean;
typedef uint16_t word;

#define HIGH 0x1
#define LOW 0x0
#define INPUT 0x01
#define OUTPUT 0x03
#define PULLUP 0x04
#define INPUT_PULLUP 0x05
#define PULLDOWN 0x08
#define INPUT_PULLDOWN 0x09
#define OPEN_DRAIN 0x10
#define OUTPUT_OPEN_DRAIN 0x13
#define BUILTIN_LED LED_BUILTIN
#define RISING 0x01
#define FALLING 0x02
#define CHANGE 0x03
#define LSBFIRST 0
#define MSBFIRST 1
#define NOT_A_PIN -1
#define NOT_AN_INTERRUPT -1
#define digitalPinToInterrupt(pin) (pin)

#define DEC 10
#define HEX 16
#define OCT 8
#define BIN 2

#define PI 3.1415926535897932384626433832795
#define HALF_PI 1.5707963267948966192313216916398
#define TWO_PI 6.283185307179586476925286766559
#define DEG_TO_RAD 0.017453292519943295769236907684886
#define RAD_TO_DEG 57.295779513082320876798154814105

#ifndef ARDUINO
#define ARDUINO 10819
#endif
#ifdef __cplusplus
// Flash and RAM share one address space here, but F("x") keeps its own type as in the ESP cores:
// libraries return it and overload on it.
class __FlashStringHelper;
#define FPSTR(p) (reinterpret_cast<const __FlashStringHelper *>(p))
#define F(s) FPSTR(PSTR(s))
#endif
#define PSTR(s) (s)
#define PROGMEM
#include "pgmspace.h" // the ESP cores' Arduino.h brings pgm_read_* in too
#define IRAM_ATTR
#define bit(b) (1UL << (b))
#define bitRead(value, b) (((value) >> (b)) & 0x01)
#define bitSet(value, b) ((value) |= (1UL << (b)))
#define bitClear(value, b) ((value) &= ~(1UL << (b)))
#define bitToggle(value, b) ((value) ^= (1UL << (b)))
#define _BV(b) (1UL << (b))
#define bitWrite(value, b, v) ((v) ? bitSet(value, b) : bitClear(value, b))
#define lowByte(w) ((uint8_t)((w) & 0xff))
#define highByte(w) ((uint8_t)((w) >> 8))
#define radians(deg) ((deg) * DEG_TO_RAD)
#define degrees(rad) ((rad) * RAD_TO_DEG)
#define sq(x) ((x) * (x))
// Timing-critical libraries (Adafruit DHT) size loops in clock cycles: the nominal 240 MHz.
#define clockCyclesPerMicrosecond() (240L)
#define microsecondsToClockCycles(a) ((a) * clockCyclesPerMicrosecond())
#define clockCyclesToMicroseconds(a) ((a) / clockCyclesPerMicrosecond())

// Port registers for libraries with a fast-pin path (Adafruit BusIO software SPI): there are no
// registers in the simulation, so these point at one scratch word.
#ifdef __cplusplus
typedef volatile uint32_t PortReg;
typedef uint32_t PortMask;
inline volatile uint32_t skema_scratch_port;
#define digitalPinToPort(pin) (0)
#define digitalPinToBitMask(pin) (1UL << ((pin) & 31))
#define portOutputRegister(port) (&skema_scratch_port)
#define portInputRegister(port) (&skema_scratch_port)
#endif

#ifndef SKEMA_ESP8266
#ifndef SKEMA_UNO_R4
#define SKEMA_ESP32_FAMILY 1
// Libraries (Adafruit NeoPixel) ask which ESP-IDF the core is built on.
#define ESP_IDF_VERSION_VAL(major, minor, patch) (((major) << 16) | ((minor) << 8) | (patch))
#define ESP_IDF_VERSION ESP_IDF_VERSION_VAL(4, 4, 7)
#endif
#endif

// One block per board, chosen by the -D flags of the build (HAL_BOARDS in build.mjs and
// esp32_hal.rs): pin names, PWM and ADC width, and what the chip reports about itself.
#if defined(SKEMA_UNO_R4)
// Uno R4 Minima and WiFi: Uno pin numbers, 5 V, a 14-bit ADC that starts at 10 bit, and a DAC on A0.
#define LED_BUILTIN 13
#define PWM_BITS_DEFAULT 8
#define PWM_HZ_DEFAULT 490
#define ADC_BITS_DEFAULT 10
#define F_CPU 48000000L
#define SKEMA_VCC_MV 5000L
#ifdef __cplusplus
static const uint8_t A0 = 14, A1 = 15, A2 = 16, A3 = 17, A4 = 18, A5 = 19, DAC = 14;
static const uint8_t SDA = 18, SCL = 19, SS = 10, MOSI = 11, MISO = 12, SCK = 13;
#endif
typedef enum { AR_DEFAULT, AR_INTERNAL, AR_EXTERNAL } skema_analog_reference;
#define analogReference(mode) ((void)(mode))
#elif defined(SKEMA_ESP8266)
// ESP8266 (NodeMCU, D1 mini, ESP-01): sketches use the board's labels or raw GPIO numbers. The
// built-in LED is GPIO2 (D4), active LOW. The ADC is 10 bit on A0.
#define LED_BUILTIN 2
#define PWMRANGE 1023
#define PWM_BITS_DEFAULT 10
#define PWM_HZ_DEFAULT 1000
#define ADC_BITS_DEFAULT 10
#define SKEMA_VCC_MV 3300L
#define ESP_CHIP_MODEL "ESP8266EX (Skema)"
#define ESP_CPU_MHZ 80
// ESP8266 core call that libraries (Adafruit GFX) sprinkle into long loops: nothing to yield to here.
#define optimistic_yield(us) ((void)0)
#define ESP_FREE_HEAP 40000
#define ESP_HEAP_SIZE 81920
#ifdef __cplusplus
static const uint8_t D0 = 16, D1 = 5, D2 = 4, D3 = 0, D4 = 2, D5 = 14, D6 = 12, D7 = 13, D8 = 15;
static const uint8_t RX = 3, TX = 1, SDA = 4, SCL = 5, A0 = 17;
static const uint8_t SD2 = 9, SD3 = 10;
static const uint8_t SS = 15, MOSI = 13, MISO = 12, SCK = 14;
#endif
#else
#define PWM_BITS_DEFAULT 8
#define PWM_HZ_DEFAULT 1000
#define ADC_BITS_DEFAULT 12
#define SKEMA_VCC_MV 3300L
#if defined(SKEMA_ESP32C3)
// ESP32-C3 SuperMini: the built-in LED is GPIO8, active LOW.
#define LED_BUILTIN 8
#define ESP_CHIP_MODEL "ESP32-C3 (Skema)"
#define ESP_CPU_MHZ 160
#define ESP_FREE_HEAP 250000
#define ESP_HEAP_SIZE 300000
#ifdef __cplusplus
static const uint8_t TX = 21, RX = 20, SDA = 8, SCL = 9, SS = 7, MOSI = 6, MISO = 5, SCK = 4;
static const uint8_t A0 = 0, A1 = 1, A2 = 2, A3 = 3, A4 = 4, A5 = 5;
#endif
#elif defined(SKEMA_ESP32S3)
// ESP32-S3-DevKitC-1: the built-in LED is a colour LED on GPIO48.
#define LED_BUILTIN 48
#define RGB_BUILTIN 48
#define RGB_BRIGHTNESS 64
#define ESP_CHIP_MODEL "ESP32-S3 (Skema)"
#define ESP_CPU_MHZ 240
#define ESP_FREE_HEAP 320000
#define ESP_HEAP_SIZE 380000
#ifdef __cplusplus
static const uint8_t TX = 43, RX = 44, SDA = 8, SCL = 9, SS = 10, MOSI = 11, MISO = 13, SCK = 12;
static const uint8_t A0 = 1, A1 = 2, A2 = 3, A3 = 4, A4 = 5, A5 = 6, A6 = 7, A7 = 8, A8 = 9, A9 = 10;
static const uint8_t A10 = 11, A11 = 12, A12 = 13, A13 = 14, A14 = 15, A15 = 16, A16 = 17, A17 = 18;
#endif
#else
#define LED_BUILTIN 2
#define ESP_CHIP_MODEL "ESP32-D0WD (Skema)"
#define ESP_CPU_MHZ 240
#define ESP_FREE_HEAP 280000
#define ESP_HEAP_SIZE 327680
#ifdef __cplusplus
static const uint8_t TX = 1, RX = 3, SDA = 21, SCL = 22, SS = 5, MOSI = 23, MISO = 19, SCK = 18;
static const uint8_t A0 = 36, A3 = 39, A4 = 32, A5 = 33, A6 = 34, A7 = 35, A10 = 4, A18 = 25, A19 = 26;
#endif
#endif
#endif
#ifndef F_CPU
#define F_CPU (ESP_CPU_MHZ * 1000000L)
#endif

#ifdef __cplusplus
template <class T, class U> constexpr auto min(const T &a, const U &b) -> decltype(a < b ? a : b) {
  return b < a ? b : a;
}
template <class T, class U> constexpr auto max(const T &a, const U &b) -> decltype(a < b ? a : b) {
  return a < b ? b : a;
}
template <class T, class L, class H> constexpr T constrain(T x, L lo, H hi) {
  return x < lo ? lo : (x > hi ? hi : x);
}

extern "C" {
#endif

void pinMode(uint8_t pin, uint8_t mode);
void digitalWrite(uint8_t pin, uint8_t value);
int digitalRead(uint8_t pin);
uint16_t analogRead(uint8_t pin);
uint32_t analogReadMilliVolts(uint8_t pin);
void analogWrite(uint8_t pin, int value);
void analogReadResolution(uint8_t bits);
void dacWrite(uint8_t pin, uint8_t value);
unsigned long millis(void);
unsigned long micros(void);
void delay(uint32_t ms);
void delayMicroseconds(uint32_t us);
void yield(void);
long map(long x, long in_min, long in_max, long out_min, long out_max);
void randomSeed(unsigned long seed);
long random_max(long max);
long random_range(long min, long max);
uint32_t esp_random(void);
unsigned long pulseIn(uint8_t pin, uint8_t state, unsigned long timeout);
void tone(uint8_t pin, unsigned int frequency, unsigned long duration);
void noTone(uint8_t pin);
void shiftOut(uint8_t data_pin, uint8_t clock_pin, uint8_t bit_order, uint8_t value);
uint8_t shiftIn(uint8_t data_pin, uint8_t clock_pin, uint8_t bit_order);

// Pin interrupts run between two statements of the sketch: while it waits in delay(), and before
// each loop().
void attachInterrupt(uint8_t pin, void (*handler)(void), int mode);
void attachInterruptArg(uint8_t pin, void (*handler)(void *), void *arg, int mode);
void detachInterrupt(uint8_t pin);
void interrupts(void);
void noInterrupts(void);

char *itoa(int value, char *out, int base);
char *utoa(unsigned int value, char *out, int base);
char *ltoa(long value, char *out, int base);
char *ultoa(unsigned long value, char *out, int base);
char *dtostrf(double value, signed char width, unsigned char precision, char *out);

#ifdef __cplusplus
}
inline long random(long max) { return random_max(max); }
inline long random(long min, long max) { return random_range(min, max); }
inline unsigned long pulseIn(uint8_t pin, uint8_t state) { return pulseIn(pin, state, 1000000UL); }
inline unsigned long pulseInLong(uint8_t pin, uint8_t state, unsigned long timeout = 1000000UL) {
  return pulseIn(pin, state, timeout);
}
inline void tone(uint8_t pin, unsigned int frequency) { tone(pin, frequency, 0); }
// Width and speed of analogWrite(). The ESP32 core also takes the pin first (core 3.x).
void analogWriteResolution(uint8_t bits);
void analogWriteFrequency(uint32_t hz);
inline void analogWriteResolution(uint8_t, uint8_t bits) { analogWriteResolution(bits); }
inline void analogWriteFrequency(uint8_t, uint32_t hz) { analogWriteFrequency(hz); }
void analogWriteRange(uint32_t range);
inline void analogWriteFreq(uint32_t hz) { analogWriteFrequency(hz); }

inline bool isAlpha(int c) { return isalpha(c) != 0; }
inline bool isAlphaNumeric(int c) { return isalnum(c) != 0; }
inline bool isAscii(int c) { return (c & ~0x7f) == 0; }
inline bool isControl(int c) { return iscntrl(c) != 0; }
inline bool isDigit(int c) { return isdigit(c) != 0; }
inline bool isGraph(int c) { return isgraph(c) != 0; }
inline bool isHexadecimalDigit(int c) { return isxdigit(c) != 0; }
inline bool isLowerCase(int c) { return islower(c) != 0; }
inline bool isPrintable(int c) { return isprint(c) != 0; }
inline bool isPunct(int c) { return ispunct(c) != 0; }
inline bool isSpace(int c) { return isspace(c) != 0; }
inline bool isUpperCase(int c) { return isupper(c) != 0; }
inline bool isWhitespace(int c) { return c == ' ' || c == '\t'; }

#ifdef SKEMA_ESP32_FAMILY
#include "esp32-hal-ledc.h"
// The colour LED on the board (and any single NeoPixel).
void rgbLedWrite(uint8_t pin, uint8_t red, uint8_t green, uint8_t blue);
inline void neopixelWrite(uint8_t pin, uint8_t red, uint8_t green, uint8_t blue) {
  rgbLedWrite(pin, red, green, blue);
}
#endif

void setup(void);
void loop(void);

#include "WString.h"
#include "Print.h"
#include "HardwareSerial.h"
#include "IPAddress.h"

#ifndef SKEMA_UNO_R4
struct EspClass {
  uint32_t getFreeHeap() { return ESP_FREE_HEAP; }
  uint32_t getHeapSize() { return ESP_HEAP_SIZE; }
  uint32_t getCpuFreqMHz() { return ESP_CPU_MHZ; }
  const char *getChipModel() { return ESP_CHIP_MODEL; }
  uint32_t getChipId() { return 0xC1B0; }
  void restart();
  void reset() { restart(); }
};
extern EspClass ESP;
#endif
#endif
