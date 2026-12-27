/**
 * roomManager.ts
 *
 * Generic, in-memory room + matchmaking store. Works for ANY gameType
 * — no Dijkstra-specific logic here. Game-specific round generation
 * and validation lives in socketHandlers.ts, keyed by gameType.
 */

import { randomUUID } from "crypto";
import type { BstMatchState } from "./socketHandlers";
import type { LinearItem, LinearRound } from "../utils/linearStructureEngine";

export interface Player {
  socketId: string;
  userId?: string;      // undefined = guest, not saved to DB
  username?: string;
  score: number;
  correctCount: number;
  totalActions: number;
  attempts: number; // every submit_step, correct or not — used for accuracy
  currentNode: string; // server-tracked position; "" before the first round starts
  linearItems?: LinearItem[];
  linearStepIndex?: number;
  linearRoundCompleted?: boolean;
}

export interface Room {
  roomId: string;
  gameType: string;
  code: string;
  players: Player[];
  status: "waiting" | "active" | "finished";
  round: number;
  currentRoundData: unknown;
  matchEndTimer: NodeJS.Timeout | null;
  floydWarshallState?: {
  playerProgress: Map<string, {
    currentStep: number;
    matrix: number[][];
  }>;
};
  bstState?: BstMatchState;
  linearRoundData?: LinearRound;
}

interface QueuedPlayer {
  socketId: string;
  userId?: string;
  username?: string;
}

const rooms = new Map<string, Room>();
const codeToRoomId = new Map<string, string>();
const randomQueues = new Map<string, QueuedPlayer[]>(); // gameType -> waiting players
const socketToRoomId = new Map<string, string>();

function generateCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no ambiguous chars (0/O, 1/I)
  let code = "";
  for (let i = 0; i < 6; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}

function newPlayer(socketId: string, userId?: string, username?: string): Player {
  return {
    socketId,
    userId,
    username,
    score: 0,
    correctCount: 0,
    totalActions: 0,
    attempts: 0,
    currentNode: "",
  };
}

export function createRoom(
  gameType: string,
  hostSocketId: string,
  userId?: string,
  username?: string
): Room | null {
  const existingRoomId = socketToRoomId.get(hostSocketId);
  if (existingRoomId) {
    const existing = rooms.get(existingRoomId);
    if (existing) return existing;
  }

  const roomId = randomUUID();
  let code = generateCode();
  while (codeToRoomId.has(code)) code = generateCode(); // avoid rare collision

  const room: Room = {
    roomId,
    gameType,
    code,
    players: [newPlayer(hostSocketId, userId, username)],
    status: "waiting",
    round: 0,
    currentRoundData: null,
    matchEndTimer: null,
  };
  rooms.set(roomId, room);
  codeToRoomId.set(code, roomId);
  socketToRoomId.set(hostSocketId, roomId);
  return room;
}

export function joinRoomByCode(
  code: string,
  socketId: string,
  userId?: string,
  username?: string
): Room | null {
  const roomId = codeToRoomId.get(code.toUpperCase());
  if (!roomId) return null;
  const room = rooms.get(roomId);
  if (!room || room.status !== "waiting" || room.players.length >= 2) return null;
  if (room.players.some((player) => player.socketId === socketId)) return null;
  if (userId && room.players.some((player) => player.userId === userId)) return null;

  room.players.push(newPlayer(socketId, userId, username));
  socketToRoomId.set(socketId, roomId);
  room.status = "active";
  return room;
}

/**
 * Returns a matched Room if a suitable opponent is already waiting in the
 * queue for this gameType, otherwise queues this socket and returns null.
 *
 * Safety invariants:
 *  - The same socketId is never added to a queue twice.
 *  - A logged-in user (non-undefined userId) is never matched with another
 *    socket that carries the same userId (same account, two tabs).
 */
export function joinRandomQueue(
  gameType: string,
  socketId: string,
  userId?: string,
  username?: string
): Room | null {
  const queue = randomQueues.get(gameType) ?? [];

  // Reject if this socket is already waiting in this queue.
  if (queue.some((p) => p.socketId === socketId)) return null;

  // Find the first queued player that is not the same socket AND not the
  // same logged-in user (prevents a user from matching with their own tab).
  const opponentIdx = queue.findIndex(
    (p) =>
      p.socketId !== socketId &&
      !(userId && p.userId && p.userId === userId),
  );

  if (opponentIdx !== -1) {
    // Remove the matched opponent from the queue (splice is O(n) but queues
    // are small, so this is fine).
    const [opponent] = queue.splice(opponentIdx, 1);
    randomQueues.set(gameType, queue);

    const roomId = randomUUID();
    const room: Room = {
      roomId,
      gameType,
      code: generateCode(), // unused for random matches, kept for consistency
      players: [
        newPlayer(opponent.socketId, opponent.userId, opponent.username),
        newPlayer(socketId, userId, username),
      ],
      status: "active",
      round: 0,
      currentRoundData: null,
      matchEndTimer: null,
    };
    rooms.set(roomId, room);
    socketToRoomId.set(opponent.socketId, roomId);
    socketToRoomId.set(socketId, roomId);
    return room;
  }

  // No compatible opponent found — queue this socket.
  queue.push({ socketId, userId, username });
  randomQueues.set(gameType, queue);
  return null;
}

export function leaveQueue(gameType: string, socketId: string): void {
  const queue = randomQueues.get(gameType);
  if (!queue) return;
  randomQueues.set(gameType, queue.filter((p) => p.socketId !== socketId));
}

export function getRoomBySocket(socketId: string): Room | null {
  const roomId = socketToRoomId.get(socketId);
  if (!roomId) return null;
  return rooms.get(roomId) ?? null;
}

export function getOpponent(room: Room, socketId: string): Player | null {
  return room.players.find((p) => p.socketId !== socketId) ?? null;
}

export function getPlayer(room: Room, socketId: string): Player | null {
  return room.players.find((p) => p.socketId === socketId) ?? null;
}

export function removeRoom(roomId: string): void {
  const room = rooms.get(roomId);
  if (!room) return;
  if (room.matchEndTimer) clearTimeout(room.matchEndTimer);
  for (const p of room.players) socketToRoomId.delete(p.socketId);
  codeToRoomId.delete(room.code);
  rooms.delete(roomId);
}

/** Call on disconnect to clean up queue membership + find their active room (if any). */
export function handleDisconnect(socketId: string): Room | null {
  for (const gameType of randomQueues.keys()) leaveQueue(gameType, socketId);
  const room = getRoomBySocket(socketId);
  return room;
}

/** Remove a socket from every random-matchmaking queue (all game types). */
export function leaveAllQueues(socketId: string): void {
  for (const gameType of randomQueues.keys()) leaveQueue(gameType, socketId);
}