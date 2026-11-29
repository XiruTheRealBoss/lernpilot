import { createEvidenceSchema, tutorEvidenceEventV1, type CreateEvidence,
  type TutorProgressRequestV1, type TutorProgressResultV1 } from '../../src/shared/contracts/analytics.ts';
import type { ProviderSession } from '../types.ts';

export interface EvidenceRow {
  owner_id: string;
  schema_version: 1;
  event_id: string;
  subject_code: 'mathematics';
  source: 'manual' | 'school_grade' | 'ai_tutor' | 'diagnostic_test';
  topic_code: string | null;
  item_id: string | null;
  attempt_id: string | null;
  attempt_number: number | null;
  grade_id: string | null;
  earned_points: number | null;
  max_points: number | null;
  occurred_at: string | null;
  difficulty: 'introductory' | 'intermediate' | 'advanced' | null;
  assessment_method: 'self_reported' | 'grade_reference' | 'deterministic' | 'ai_assessed';
  verification: 'unverified' | 'server_verified';
  hints_used: number | null;
}

export type EvidenceRecord = EvidenceRow & { id: string; created_at: string };
export type EvidenceDto = Omit<EvidenceRecord, 'owner_id'>;
export interface AnalyticsGateway {
  create(session: ProviderSession, input: CreateEvidence): Promise<{ evidence: EvidenceDto; created: boolean }>;
  list(session: ProviderSession, limit: number, after?: string): Promise<EvidenceDto[]>;
  delete(session: ProviderSession, id: string): Promise<boolean>;
}

export interface TutorProgressReader {
  readForSession(session: ProviderSession, request: TutorProgressRequestV1): Promise<TutorProgressResultV1>;
}

function base(session: ProviderSession, event: string, source: EvidenceRow['source']): EvidenceRow {
  return { owner_id: session.user.id, schema_version: 1, event_id: event, subject_code: 'mathematics',
    source, topic_code: null, item_id: null, attempt_id: null, attempt_number: null, grade_id: null,
    earned_points: null, max_points: null, occurred_at: null, difficulty: null, hints_used: null,
    assessment_method: 'self_reported', verification: 'unverified' };
}

export function toClientEvidence(session: ProviderSession, input: unknown): EvidenceRow {
  const event = createEvidenceSchema.parse(input);
  if (event.source === 'school_grade') {
    return { ...base(session, event.gradeId, event.source), grade_id: event.gradeId, assessment_method: 'grade_reference' };
  }
  return { ...base(session, event.eventId, event.source), topic_code: event.topicCode ?? null,
    earned_points: event.earnedPoints, max_points: event.maxPoints,
    occurred_at: event.occurredAt, difficulty: event.difficulty ?? null };
}

/** Call only from trusted server code after scoring and verifying the user session. */
export function acceptTutorEvidence<T>(session: ProviderSession, input: unknown,
  scoring: 'deterministic-scoring-confirmed' | 'unverified',
  write: (evidence: EvidenceRow) => Promise<T>): Promise<T> {
  const event = tutorEvidenceEventV1.parse(input);
  const verified = scoring === 'deterministic-scoring-confirmed';
  if (verified !== (event.assessmentMethod === 'deterministic')) {
    throw new Error('The event does not match the server scoring decision.');
  }
  return write({
    ...base(session, event.eventId, event.source), topic_code: event.topicCode, item_id: event.itemId,
    attempt_id: event.attemptId, attempt_number: event.attemptNumber, earned_points: event.earnedPoints,
    max_points: event.maxPoints, occurred_at: event.occurredAt, hints_used: event.hintsUsed ?? null,
    assessment_method: event.assessmentMethod,
    verification: verified ? 'server_verified' : 'unverified',
  });
}
