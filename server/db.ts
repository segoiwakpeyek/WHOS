import { Pool } from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const connectionString = process.env.DATABASE_URL;

export const pool = connectionString
  ? new Pool({
      connectionString,
      ssl: {
        rejectUnauthorized: false,
      },
    })
  : null;

export async function initDatabase(): Promise<boolean> {
  if (!pool) {
    console.warn('[DB] DATABASE_URL not configured. Running in memory-only mode.');
    return false;
  }

  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS witp_rooms (
        room_code VARCHAR(16) PRIMARY KEY,
        room_data JSONB NOT NULL,
        session_data JSONB,
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS witp_leaderboard (
        player_name VARCHAR(64) PRIMARY KEY,
        games_played INTEGER DEFAULT 0,
        wins INTEGER DEFAULT 0,
        total_points INTEGER DEFAULT 0,
        correct_human_guesses INTEGER DEFAULT 0,
        times_exposed INTEGER DEFAULT 0,
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    console.log('[DB] PostgreSQL tables initialized.');
    return true;
  } catch (err) {
    console.error('[DB] Failed to initialize PostgreSQL tables:', err);
    return false;
  }
}
