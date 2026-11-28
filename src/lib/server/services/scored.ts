/**
 * Which attempts count in aggregates (dashboard, statistics, export of results).
 *
 * Attempts of an assessment that is still running are excluded until it ends: their correctness
 * must not be disclosed before completion (AG-034, ADR 0012), not even as a count.
 */

import { sql } from 'drizzle-orm';
import { sessions } from '../db/schema.js';

export const disclosedAttempts = sql`not (${sessions.mode} = 'assessment' and ${sessions.status} = 'active')`;
