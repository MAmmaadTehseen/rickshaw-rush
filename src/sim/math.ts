export interface Vec { x: number; z: number }
/** A place and the way something there is facing. */
export interface Pose extends Vec { yaw: number }

export const TAU = Math.PI * 2
export const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n))
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k
/** Moves `from` towards `to`, by no more than `by`. */
export const approach = (from: number, to: number, by: number) => (from < to ? Math.min(to, from + by) : Math.max(to, from - by))
/** An angle brought back between -PI and PI. */
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
export const dist = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.z - b.z)

/** The sideways unit vector to the left of a heading. Yaw 0 looks along +z, and yaw grows towards the left (+x). */
export const leftOf = (yaw: number): Vec => ({ x: Math.cos(yaw), z: -Math.sin(yaw) })
export const forwardOf = (yaw: number): Vec => ({ x: Math.sin(yaw), z: Math.cos(yaw) })

/** An upright box seen from above. */
export interface Box { x0: number; z0: number; x1: number; z1: number }
export const box = (x0: number, z0: number, x1: number, z1: number): Box => ({ x0, z0, x1, z1 })
export const inBox = (b: Box, p: Vec, grow = 0) => p.x > b.x0 - grow && p.x < b.x1 + grow && p.z > b.z0 - grow && p.z < b.z1 + grow
