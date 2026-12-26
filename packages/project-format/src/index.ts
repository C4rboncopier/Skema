export * from './schema'
export * from './air'
export * from './movingObjects'
export * from './water'
export * from './fire'
export { createEmptyProject, IDENTITY_TRANSFORM, type CreateProjectOptions } from './create'
export { migrate, UnsupportedVersionError } from './migrations'
export { parseProject, serializeProject, type ParseResult } from './io'

/** File extension of a saved project. */
export const PROJECT_FILE_EXTENSION = 'skema'
