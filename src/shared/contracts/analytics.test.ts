import { describe, expect, it } from 'vitest';
import { createEvidenceSchema, tutorEvidenceEventV1, tutorProgressRequestV1, tutorProgressResultV1 } from './analytics.ts';

const event = { schemaVersion: 1, subject: 'mathematics', eventId: '84e3179b-13f0-4c89-a7ab-b71c3531960a',
  earnedPoints: 2.5, maxPoints: 5, occurredAt: '2026-11-29T10:00:00-03:00' };

describe('LA1 contracts', () => {
  it('validates a manual event with optional topic and normalizes its timestamp', () => {
    expect(createEvidenceSchema.parse({ ...event, source: 'manual' })).toMatchObject({
      occurredAt: '2026-11-29T13:00:00.000Z', earnedPoints: 2.5,
    });
  });
  it.each([
    { earnedPoints: -1 }, { earnedPoints: 6 }, { earnedPoints: 0.12345 }, { earnedPoints: Infinity },
    { maxPoints: 0 }, { maxPoints: 1_000_001 }, { ownerId: event.eventId },
    { verification: 'server_verified' }, { schemaVersion: 2 }, { topicCode: 'a topic' },
    { occurredAt: '0000-01-01T00:00:00+01:00' }, { occurredAt: '9999-12-31T23:59:59-01:00' },
  ])('rejects invalid manual values %j', (invalid) => {
    expect(createEvidenceSchema.safeParse({ ...event, source: 'manual', ...invalid }).success).toBe(false);
  });
  it('allows linking a school grade without inferring a topic', () => {
    const input = { schemaVersion: 1, subject: 'mathematics', source: 'school_grade', gradeId: event.eventId };
    expect(createEvidenceSchema.safeParse(input).success).toBe(true);
    expect(createEvidenceSchema.safeParse({ ...input, topicCode: 'fractions' }).success).toBe(false);
  });
  it.each(['diagnostic_test', 'ai_tutor'])('validates attempts from %s only on the tutor contract', (source) => {
    const input = { ...event, source, itemId: event.eventId, attemptId: event.eventId,
      attemptNumber: 2, topicCode: 'fractions', hintsUsed: 0, assessmentMethod: 'ai_assessed' };
    expect(tutorEvidenceEventV1.safeParse(input).success).toBe(true);
    expect(createEvidenceSchema.safeParse(input).success).toBe(false);
    expect(tutorEvidenceEventV1.safeParse({ ...input, topicCode: undefined }).success).toBe(false);
    expect(tutorEvidenceEventV1.safeParse({ ...input, prompt: 'synthetic' }).success).toBe(false);
  });
  it('defines an account-neutral read contract and represents absent mastery as null', () => {
    const input = { schemaVersion: 1, subject: 'mathematics', topicCodes: ['fractions'] };
    expect(tutorProgressRequestV1.safeParse(input).success).toBe(true);
    expect(tutorProgressRequestV1.safeParse({ ...input, userId: event.eventId }).success).toBe(false);
    expect(tutorProgressRequestV1.safeParse({ ...input, topicCodes: ['fractions', 'fractions'] }).success).toBe(false);
    expect(tutorProgressResultV1.safeParse({ schemaVersion: 1, subject: 'mathematics',
      topics: [{ topicCode: 'fractions', mastery: null }] }).success).toBe(true);
  });
});
