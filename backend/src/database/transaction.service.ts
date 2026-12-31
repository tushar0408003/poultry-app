import { BadRequestException, ConflictException, Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import type { ClientSession, Connection, Model } from 'mongoose';
import { flag, isProduction } from '../config/env.validation';
import { SavedRequest } from './saved-request.schema';

/**
 * Runs multi-document writes atomically.
 *
 * MongoDB transactions need a replica set (or sharded cluster). On a standalone
 * server we fall back to running the same work without a session and log a
 * warning at startup. Services validate everything *before* writing, so the
 * fallback only loses atomicity if the process dies mid-operation.
 */
@Injectable()
export class TransactionService implements OnApplicationBootstrap {
  private readonly logger = new Logger(TransactionService.name);
  private supported = false;

  constructor(
    @InjectConnection() private readonly connection: Connection,
    private readonly config: ConfigService,
    @InjectModel(SavedRequest.name) private readonly requests: Model<SavedRequest>,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const db = this.connection.db;
    if (!db) return;
    const hello = await db.admin().command({ hello: 1 });
    this.supported = Boolean(hello.setName) || hello.msg === 'isdbgrid';
    if (this.supported) {
      this.logger.log(`MongoDB transactions enabled (replica set "${hello.setName ?? 'mongos'}")`);
    } else if (flag(this.config, 'REQUIRE_TRANSACTIONS', isProduction(this.config))) {
      throw new Error(
        'MongoDB transactions are required (REQUIRE_TRANSACTIONS) but the server is standalone. ' +
          'Run MongoDB as a replica set (see README) or set REQUIRE_TRANSACTIONS=false.',
      );
    } else {
      this.logger.warn(
        'MongoDB is running standalone: transactions are DISABLED. ' +
          'Convert it to a single-node replica set for full atomicity (see README).',
      );
    }
  }

  get transactionsSupported(): boolean {
    return this.supported;
  }

  async run<T>(work: (session: ClientSession | undefined) => Promise<T>): Promise<T> {
    if (!this.supported) return work(undefined);
    const session = await this.connection.startSession();
    try {
      // withTransaction retries the callback on transient errors (e.g. write
      // conflicts from concurrent payments), re-running every read and check.
      return await session.withTransaction(() => work(session));
    } finally {
      await session.endSession();
    }
  }

  /**
   * run(), but a repeat of a save that already went through returns the first result and writes nothing.
   * The key is stored in the same transaction as the work, so there is never one without the other.
   * shortcut: on standalone MongoDB two copies arriving at the same moment are both recorded; production requires transactions.
   */
  async runOnce<T>(key: string | undefined, payload: unknown, work: (session: ClientSession | undefined) => Promise<T>): Promise<T> {
    if (!key) return this.run(work);
    if (key.length > 100) throw new BadRequestException('Idempotency-Key is too long');
    const sent = JSON.stringify(payload);
    const earlier = async (session?: ClientSession): Promise<{ result: T } | null> => {
      const saved = await this.requests.findById(key).session(session ?? null).lean<SavedRequest>().exec();
      if (!saved) return null;
      if (saved.payload !== sent) {
        throw new ConflictException('Your first save did go through, with the earlier values. Check the list before saving again.');
      }
      return { result: saved.result as T };
    };
    try {
      return await this.run(async (session) => {
        const done = await earlier(session);
        if (done) return done.result;
        const result = await work(session);
        await this.requests.create([{ _id: key, payload: sent, result }], { session });
        return result;
      });
    } catch (e) {
      // Another copy of this save was committed while this one was running.
      const done = (e as { code?: number }).code === 11000 ? await earlier() : null;
      if (!done) throw e;
      return done.result;
    }
  }
}
