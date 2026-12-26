import type { ProjectTemplate } from '@/types/templates'
import { TemplateBuilder, WIRE } from './builder'
import { ROBOT_ARM_UNO } from './robotArmSketch'

/** Uno + CNC shield + a closed arm with three geared joints, and a magnet on a relay that carries a steel disc. */
export const robotArmTemplate: ProjectTemplate = {
  meta: {
    id: 'robot-arm',
    name: 'Robot arm',
    description: 'Three stepper motors move an arm that carries a steel disc with a magnet.',
    boards: ['Arduino Uno', 'CNC shield'],
    pictureParts: ['uno', 'arm_joint_nema17', 'arm_closed_base'],
  },
  build(options) {
    const b = new TemplateBuilder('Robot arm', options)
    b.part('base-1', 'arm_closed_base', 'Arm base', 0, 0)
      .mounted('joint-base', 'arm_joint_nema17', 'Base joint', 'base-1', 'arm_joint')
      .mounted('shoulder-1', 'arm_closed_shoulder', 'Shoulder', 'joint-base', 'arm_flange')
      .mounted('joint-shoulder', 'arm_joint_nema17', 'Shoulder joint', 'shoulder-1', 'arm_joint')
      .mounted('upper-1', 'arm_closed_upper', 'Upper arm', 'joint-shoulder', 'arm_flange')
      .mounted('joint-elbow', 'arm_joint_nema17', 'Elbow joint', 'upper-1', 'arm_joint')
      .mounted('fore-1', 'arm_closed_fore', 'Forearm', 'joint-elbow', 'arm_flange')
      .mounted('magnet-1', 'arm_tool_magnet', 'Magnet', 'fore-1', 'arm_wrist')
      // 20 cm from the middle of the base, 40 degrees to the left of the arm.
      .part('disc-1', 'steel_disc', 'Steel disc', 0.1532, -0.1286)
      .part('uno-1', 'uno', 'Uno', -0.2, 0)
      // Two jumpers under each driver: four small steps for every full step.
      .mounted('cnc-1', 'shield_cnc_v3', 'CNC shield', 'uno-1', 'arduino_r3', { microsteps: '4' })
      .part('supply-1', 'dc_jack', 'Motor supply', -0.165, -0.06, { v_nominal: 12 })
      .part('relay-1', 'relay_1ch', 'Magnet relay', -0.2, 0.06)
      .part('supply-2', 'dc_jack', 'Magnet supply', -0.165, 0.095, { v_nominal: 5 })
      .wire('supply-1.positive', 'cnc-1.VMOT', WIRE.v12)
      .wire('supply-1.negative', 'cnc-1.VMOT_GND', WIRE.ground)
    // The cables of the joints and the magnet run through the arm to the sockets at its back.
    for (const [joint, axis] of ['X', 'Y', 'Z'].entries()) {
      for (const coil of ['A1', 'A2', 'B1', 'B2']) {
        b.wire(`base-1.J${joint + 1}_${coil}`, `cnc-1.${axis}_${coil}`, WIRE.output)
      }
    }
    b.wire('relay-1.VCC', 'cnc-1.5V', WIRE.v5)
      .wire('relay-1.GND', 'cnc-1.GND_1', WIRE.ground)
      .wire('relay-1.IN', 'cnc-1.A3', WIRE.output)
      .wire('supply-2.positive', 'relay-1.COM', WIRE.v5)
      .wire('base-1.TOOL_PLUS', 'relay-1.NO', WIRE.output)
      .wire('base-1.TOOL_MINUS', 'supply-2.negative', WIRE.ground)
      .firmware('uno-1', 'arduino', ROBOT_ARM_UNO)
      .view([0, 0.13, 0], [0.42, 0.42, 0.55])
    return b.doc
  },
}
