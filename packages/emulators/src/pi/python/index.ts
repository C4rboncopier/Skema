import { RPI_GPIO_PY, GPIOZERO_PY, GPIOZERO_TONES_PY } from './gpio'
import {
  ADAFRUIT_MOTOR_PY,
  ADAFRUIT_MOTORKIT_PY,
  ADAFRUIT_PCA9685_PY,
  ADAFRUIT_STEPPER_PY,
  BOARD_PY,
  BUSIO_PY,
  SENSE_HAT_PY,
} from './hats'
import { SERIAL_PY, SMBUS2_PY, SMBUS_PY, SPIDEV_PY } from './buses'
import { MFRC522_PY } from './rfid'
import { LIBCAMERA_PY, PICAMERA2_PY } from './camera'
import { SKEMA_BOOT_PY, SKEMA_INIT_PY, SKEMA_RUNNER_PY } from './skemaCore'
import {
  SKEMA_SOCKET_PY,
  PAHO_CLIENT_PY,
  PAHO_PUBLISH_PY,
  PAHO_SUBSCRIBE_PY,
  REQUESTS_PY,
} from './net'

export { SKEMA_BOOT_PY }

/** Where the Skema Python modules live in the Pi's file system (first on `sys.path`). */
export const SKEMA_PY_LIB = '/home/pi/.skema/lib'

/** Skema's Python modules, by path below `SKEMA_PY_LIB`. */
export const SKEMA_PYTHON_MODULES: Readonly<Record<string, string>> = {
  'skema/__init__.py': SKEMA_INIT_PY,
  'skema/_runner.py': SKEMA_RUNNER_PY,
  'skema_socket.py': SKEMA_SOCKET_PY,
  'RPi/__init__.py': '',
  'RPi/GPIO.py': RPI_GPIO_PY,
  'gpiozero/__init__.py': GPIOZERO_PY,
  'gpiozero/tones.py': GPIOZERO_TONES_PY,
  'smbus2/__init__.py': SMBUS2_PY,
  'smbus.py': SMBUS_PY,
  'spidev.py': SPIDEV_PY,
  'mfrc522/__init__.py': MFRC522_PY,
  'serial/__init__.py': SERIAL_PY,
  'paho/__init__.py': '',
  'paho/mqtt/__init__.py': "__version__ = '2.1.0 (Skema)'\n",
  'paho/mqtt/client.py': PAHO_CLIENT_PY,
  'paho/mqtt/publish.py': PAHO_PUBLISH_PY,
  'paho/mqtt/subscribe.py': PAHO_SUBSCRIBE_PY,
  'requests/__init__.py': REQUESTS_PY,
  // Pi HATs (9.14)
  'sense_hat/__init__.py': SENSE_HAT_PY,
  'board.py': BOARD_PY,
  'busio.py': BUSIO_PY,
  'adafruit_pca9685.py': ADAFRUIT_PCA9685_PY,
  'adafruit_motor/__init__.py': '',
  'adafruit_motor/motor.py': ADAFRUIT_MOTOR_PY,
  'adafruit_motor/stepper.py': ADAFRUIT_STEPPER_PY,
  'adafruit_motorkit.py': ADAFRUIT_MOTORKIT_PY,
  // Pi camera (9.4)
  'picamera2/__init__.py': PICAMERA2_PY,
  'libcamera/__init__.py': LIBCAMERA_PY,
}
