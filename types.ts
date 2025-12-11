import * as THREE from 'three';

export type GameState = 'MENU' | 'PLAYING' | 'GAME_OVER';

export type FruitType = 'watermelon' | 'poop' | 'bomb';

export interface FruitEntity {
  id: string;
  type: FruitType;
  mesh: THREE.Object3D;
  velocity: THREE.Vector3;
  angularVelocity: THREE.Vector3;
  radius: number;
  sliced: boolean;
}

export interface ParticleEntity {
  id: string;
  mesh: THREE.Object3D;
  velocity: THREE.Vector3;
  life: number; // 0 to 1
}

export interface HandPosition {
  x: number; // Normalized 0-1
  y: number; // Normalized 0-1
  z: number; // Depth estimate
}