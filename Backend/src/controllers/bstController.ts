  import type { Request, Response } from "express";
  import { randomUUID } from "crypto";
  import jwt from "jsonwebtoken";
  import mongoose from "mongoose";
  import BstMatch from "../models/BstMatch";
  import User from "../models/User";
  import UserActivity from "../models/UserActivity";
  import { recordActivityAndXP } from "../utils/activityTracker";

const BST_ROUND_MS = 60_000;
  const BST_TRAVERSAL_XP_PER_ROUND = 10;
  const BST_TRAVERSAL_ROUND_COUNT = 4;
  const BST_TRAVERSAL_MODES = ["inorder", "preorder", "postorder"] as const;

  export type BstTraversalMode = (typeof BST_TRAVERSAL_MODES)[number];

  interface BSTNode {
    value: number;
    left: BSTNode | null;
    right: BSTNode | null;
  }

  function insertBST(root: BSTNode | null, value: number): BSTNode {
    if (!root) return { value, left: null, right: null };
    if (value < root.value) return { ...root, left: insertBST(root.left, value) };
    if (value > root.value) return { ...root, right: insertBST(root.right, value) };
    return root;
  }

  export function getBstTraversal(numbers: number[], mode: BstTraversalMode): number[] {
    const root = numbers.reduce<BSTNode | null>((tree, value) => insertBST(tree, value), null);
    const visit = (node: BSTNode | null): number[] => {
      if (!node) return [];
      const left = visit(node.left);
      const right = visit(node.right);
      if (mode === "inorder") return [...left, node.value, ...right];
      if (mode === "preorder") return [node.value, ...left, ...right];
      return [...left, ...right, node.value];
    };
    return visit(root);
  }

  function isTraversalMode(value: unknown): value is BstTraversalMode {
    return typeof value === "string" &&
      BST_TRAVERSAL_MODES.includes(value as BstTraversalMode);
  }

  function todayUTC(): Date {
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    return today;
  }

  async function sendTraversalResult(
    res: Response,
    userId: string,
    match: InstanceType<typeof BstMatch>
  ): Promise<void> {
    const [user, activity] = await Promise.all([
      User.findById(userId).select("totalXP").lean(),
      UserActivity.findOne({ user_id: userId, activity_date: todayUTC() })
        .select("points_earned")
        .lean(),
    ]);

    if (!user) {
      res.status(404).json({ success: false, message: "User not found" });
      return;
    }

    res.status(200).json({
      success: true,
      data: {
        matchId: match.matchId,
        correct: match.completed,
        finalized: match.finalized,
        xpAwarded: match.xpRecorded,
        score: match.score,
        attempts: match.attempts,
        totalXP: user.totalXP,
        xpToday: activity?.points_earned ?? 0,
      },
    });
  }

function optionalAuthenticatedUserId(req: Request): string | undefined {
  const token = req.headers.authorization?.replace(/^Bearer\s+/i, "");
  if (!token || !process.env.JWT_SECRET) return undefined;
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET) as { userId?: unknown };
    return typeof payload.userId === "string" ? payload.userId : undefined;
  } catch {
    return undefined;
  }
}

export function resolveBstFinalOutcome(
  numbers: number[],
  deadlineAt: Date,
  completed: boolean,
  placedCount: number,
  nowMs: number = Date.now()
): { validCompletion: boolean; score: number; expired: boolean } {
  const requiredPlacements = Math.max(0, numbers.length - 1);
  const validCompletion = completed
    && placedCount === requiredPlacements
    && nowMs < deadlineAt.getTime();
  return {
    validCompletion,
    score: validCompletion ? Math.min(60, placedCount * 10) : 0,
    expired: !validCompletion,
  };
}

  /**
   * Generates a set of unique numbers that form a visually appealing BST.
   */
  function generateBstQuestionSet(count: number = 7): number[] {
    const min = 10;
    const max = 90;
    const set = new Set<number>();

    while (set.size < count) {
      // Generate distinct two-digit numbers rounded to multiples of 5 for clean UI
      const val = Math.floor(Math.random() * ((max - min) / 5 + 1)) * 5 + min;
      set.add(val);
    }

    const nums = Array.from(set);

    // Sort and select a middle element as root to ensure a balanced initial split
    nums.sort((a, b) => a - b);
    const midIndex = Math.floor(nums.length / 2);
    const root = nums.splice(midIndex, 1)[0];

    // Shuffle the remaining numbers
    for (let i = nums.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [nums[i], nums[j]] = [nums[j], nums[i]];
    }

    return [root, ...nums];
  }

  /**
   * GET /api/games/bst/question
   * Returns a new set of numbers and initializes a match session.
   */
  export const getQuestion = async (req: Request, res: Response): Promise<void> => {
    try {
      const requestedMode = req.query.mode;
      const traversalMode = requestedMode === undefined
        ? null
        : isTraversalMode(requestedMode) ? requestedMode : undefined;
      if (traversalMode === undefined) {
        res.status(400).json({ success: false, message: "Invalid BST traversal mode" });
        return;
      }

      const userId = optionalAuthenticatedUserId(req);
      const requestId = typeof req.query.requestId === "string" ? req.query.requestId : undefined;
      const round = Number(req.query.round ?? 1);
      if (traversalMode && !userId) {
        res.status(401).json({ success: false, message: "Authentication is required for traversal rounds" });
        return;
      }
      if (traversalMode && (!Number.isInteger(round) || round < 1 || round > BST_TRAVERSAL_ROUND_COUNT)) {
        res.status(400).json({ success: false, message: "Invalid BST traversal round" });
        return;
      }
      if (traversalMode && (!requestId || requestId.length > 100)) {
        res.status(400).json({ success: false, message: "requestId is required" });
        return;
      }

      const count = parseInt(req.query.count as string) || 7;
      const numbers = generateBstQuestionSet(count);
      const matchId = `bst_${randomUUID().substring(0, 8)}`;
      const deadlineAt = new Date(Date.now() + BST_ROUND_MS);

      let match: InstanceType<typeof BstMatch>;
      if (requestId) {
        match = await BstMatch.findOneAndUpdate(
          { requestId },
          {
            $setOnInsert: {
              matchId,
              requestId,
              ...(userId ? { userId } : {}),
              gameMode: traversalMode ?? "construct",
              round,
              numbers,
              score: 0,
              completed: false,
              finalized: false,
              expired: false,
              deadlineAt,
            },
          },
          { upsert: true, new: true }
        );
      } else {
        match = new BstMatch({
          matchId,
          numbers,
          deadlineAt,
          gameMode: traversalMode ?? "construct",
          round,
          ...(userId ? { userId } : {}),
        });
        await match.save();
      }

      if (traversalMode &&
        (match.userId !== userId || match.gameMode !== traversalMode || match.round !== round)) {
        res.status(409).json({ success: false, message: "Traversal round request conflicts with an existing round" });
        return;
      }

      res.status(200).json({
        success: true,
        data: {
          matchId: match.matchId,
          numbers: match.numbers,
          deadlineAt: match.deadlineAt,
          gameMode: match.gameMode,
          round: match.round,
          finalized: match.finalized,
          completed: match.completed,
          xpAwarded: match.xpRecorded,
          score: match.score,
          attempts: match.attempts,
        },
      });
    } catch (error) {
      console.error("Error generating BST question:", error);
      res.status(500).json({ success: false, message: "Server Error" });
    }
  };

async function submitTraversalRound(
  req: Request,
  res: Response,
  userId: string
): Promise<void> {
  const dbSession = await mongoose.startSession();
  try {
    const { matchId, answer, skip, attempts: submittedAttempts } = req.body ?? {};
    if (typeof matchId !== "string" || matchId.length === 0) {
      res.status(400).json({ success: false, message: "matchId is required" });
      return;
    }
    if (skip !== true && (!Array.isArray(answer) ||
      answer.some((value: unknown) => !Number.isSafeInteger(value)))) {
      res.status(400).json({ success: false, message: "Answer must be an array of integers" });
      return;
    }

    let match: InstanceType<typeof BstMatch> | null = null;
    await dbSession.withTransaction(async () => {
      match = null;
      const existing = await BstMatch.findOne({
        matchId,
        userId,
        gameMode: { $in: BST_TRAVERSAL_MODES },
      }).session(dbSession);
      if (!existing) return;

      if (existing.finalized) {
        if (existing.completed && existing.score > 0 && !existing.xpRecorded) {
          const finalized = await BstMatch.findOneAndUpdate(
            { _id: existing._id, finalized: true, xpRecorded: { $ne: true } },
            { $set: { xpRecorded: true } },
            { new: true, session: dbSession }
          );
          if (finalized) {
            await recordActivityAndXP(userId, finalized.score, 1, dbSession);
            match = finalized;
          } else {
            match = await BstMatch.findById(existing._id).session(dbSession);
          }
        } else {
          match = existing;
        }
        return;
      }

      const expired = Date.now() >= existing.deadlineAt.getTime();
      if (skip === true || expired) {
        const attemptCount = Number.isSafeInteger(submittedAttempts) && submittedAttempts >= existing.attempts
          ? Math.min(submittedAttempts, 10_000)
          : existing.attempts;
        match = await BstMatch.findOneAndUpdate(
          { _id: existing._id, finalized: { $ne: true } },
          {
            $set: {
              completed: false,
              finalized: true,
              expired,
              score: 0,
              correctCount: 0,
              accuracy: 0,
              attempts: attemptCount,
            },
          },
          { new: true, session: dbSession }
        );
        return;
      }

      const expected = getBstTraversal(existing.numbers, existing.gameMode as BstTraversalMode);
      const correct = answer.length === expected.length &&
        answer.every((value: number, index: number) => value === expected[index]);

      if (!correct) {
        match = await BstMatch.findOneAndUpdate(
          { _id: existing._id, finalized: { $ne: true } },
          { $inc: { attempts: 1 } },
          { new: true, session: dbSession }
        );
        return;
      }

      const attempts = Number.isSafeInteger(submittedAttempts) && submittedAttempts >= existing.attempts + 1
        ? Math.min(submittedAttempts, 10_000)
        : existing.attempts + 1;
      const finalized = await BstMatch.findOneAndUpdate(
        { _id: existing._id, finalized: { $ne: true } },
        {
          $set: {
            completed: true,
            finalized: true,
            expired: false,
            score: BST_TRAVERSAL_XP_PER_ROUND,
            correctCount: 1,
            accuracy: Number((100 / attempts).toFixed(2)),
            attempts,
            xpRecorded: true,
          },
        },
        { new: true, session: dbSession }
      );
      if (!finalized) {
        match = await BstMatch.findById(existing._id).session(dbSession);
        return;
      }

      await recordActivityAndXP(userId, finalized.score, 1, dbSession);
      match = finalized;
    });

    if (!match) {
      res.status(404).json({ success: false, message: "BST traversal round not found" });
      return;
    }
    await sendTraversalResult(res, userId, match);
  } catch (error) {
    console.error("Error submitting BST traversal answer:", error);
    res.status(500).json({ success: false, message: "Submission Server Error" });
  } finally {
    await dbSession.endSession();
  }
};

  /**
   * POST /api/games/bst/validate
   * Server-side check for verifying if a node placement satisfies BST properties.
   */
  export const validatePlacement = async (req: Request, res: Response): Promise<void> => {
    try {
      const { parentValue, side, value } = req.body;

      if (parentValue === undefined || !side || value === undefined) {
        res.status(400).json({ success: false, message: "Invalid payload parameters" });
        return;
      }

      let isValid = false;
      if (side === "left" && value < parentValue) {
        isValid = true;
      } else if (side === "right" && value > parentValue) {
        isValid = true;
      }

      res.status(200).json({
        success: true,
        valid: isValid,
      });
    } catch (error) {
      console.error("Error validating BST drop:", error);
      res.status(500).json({ success: false, message: "Validation Server Error" });
    }
  };

  /**
   * POST /api/games/bst/submit
   * Records the final game completion score and marks the match session as finished.
   */
  export const submitScore = async (req: Request, res: Response): Promise<void> => {
    try {
      const { matchId, completed, placed, attempts } = req.body;

      if (typeof matchId !== "string" || matchId.length === 0) {
        res.status(400).json({ success: false, message: "matchId is required" });
        return;
      }

      const existing = await BstMatch.findOne({ matchId });
      if (!existing) {
        res.status(404).json({ success: false, message: "BST match not found" });
        return;
      }
      const userId = optionalAuthenticatedUserId(req);
      if (existing.userId && existing.userId !== userId) {
        res.status(403).json({ success: false, message: "BST match belongs to another user" });
        return;
      }
      if (existing.gameMode !== "construct") {
        if (!userId || existing.userId !== userId) {
          res.status(userId ? 403 : 401).json({
            success: false,
            message: userId ? "BST traversal round belongs to another user" : "Authentication is required for traversal rounds",
          });
          return;
        }
        await submitTraversalRound(req, res, userId);
        return;
      }

      const deadlineAt = existing.deadlineAt ?? new Date(existing.createdAt.getTime() + 60_000);
      const placedCount = Array.isArray(placed) ? placed.length : 0;
      const attemptCount = typeof attempts === "number" && Number.isFinite(attempts)
        ? Math.max(placedCount, Math.floor(attempts))
        : placedCount;
      const accuracy = attemptCount > 0
        ? Number(((placedCount / attemptCount) * 100).toFixed(2))
        : 0;
      const outcome = resolveBstFinalOutcome(
        existing.numbers,
        deadlineAt,
        completed === true,
        placedCount
      );
      const { validCompletion, score: finalScore } = outcome;

      const finalized = await BstMatch.findOneAndUpdate(
        { matchId, finalized: { $ne: true } },
        {
          score: finalScore,
          correctCount: validCompletion ? placedCount : 0,
          attempts: attemptCount,
          accuracy: validCompletion ? accuracy : 0,
          completed: validCompletion,
          finalized: true,
          expired: outcome.expired,
          deadlineAt,
        },
        { new: true }
      );

      const match = finalized ?? existing;
      if (finalized && userId && finalized.score > 0) {
        const xpClaim = await BstMatch.findOneAndUpdate(
          { _id: finalized._id, xpRecorded: { $ne: true } },
          { $set: { xpRecorded: true } },
          { new: true }
        );
        if (xpClaim) await recordActivityAndXP(userId, finalized.score);
      }

      res.status(200).json({
        success: true,
        message: validCompletion
          ? "BST challenge results recorded successfully"
          : "Incomplete BST round finalized with zero score",
        data: {
          matchId,
          score: match.score,
          completed: match.completed,
          finalized: match.finalized,
          expired: match.expired,
          placedCount,
          attempts: attemptCount,
          accuracy: validCompletion ? accuracy : 0,
          deadlineAt,
        },
      });
    } catch (error) {
      console.error("Error submitting BST score:", error);
      res.status(500).json({ success: false, message: "Submission Server Error" });
    }
  };