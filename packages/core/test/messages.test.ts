import { describe, expect, it } from 'vitest';
import { breakMessage, formatBlockers, leaveEarlyNote, parseBlockers } from '../src/index.ts';

describe('blockers', () => {
  it('reads as one natural sentence', () => {
    expect(formatBlockers([])).toBe('None');
    expect(formatBlockers([{ label: 'Fever', level: 'Mild' }])).toBe('Mild fever');
    expect(formatBlockers([{ label: 'Fever', level: 'Mild' }, { label: 'Headache' }])).toBe('Mild fever, headache');
    expect(formatBlockers([{ label: 'Cold', level: 'Severe' }, { label: 'Electricity outage' }])).toBe('Severe cold, Electricity outage');
    expect(formatBlockers([{ label: 'Headache', level: 'Moderate' }])).toBe('Moderate headache');
  });

  it('reads saved text back into choices', () => {
    expect(parseBlockers('None')).toEqual([]);
    expect(parseBlockers('')).toEqual([]);
    expect(parseBlockers('Mild fever, headache')).toEqual([
      { label: 'Fever', level: 'Mild' },
      { label: 'Headache', level: null },
    ]);
    expect(parseBlockers('Waiting for copy')).toEqual([{ label: 'Waiting for copy', level: null }]);
  });
});

describe('leaving early', () => {
  it('uses the office wording', () => {
    expect(leaveEarlyNote({ minutes: 60, when: 'tonight', reason: 'Doctor appointment' })).toBe('Leaving early due to doctor appointment, will cover 1 hr tonight.');
    expect(leaveEarlyNote({ minutes: 45, when: 'tomorrow' })).toBe('Leaving 45 mins early, will cover it tomorrow.');
    expect(leaveEarlyNote({ minutes: 90, when: 'later', reason: 'due to a family event.' })).toBe('Leaving early due to a family event, will cover 1 hr 30 mins on another office day.');
  });
});

describe('break messages', () => {
  it('fills in the length', () => {
    expect(breakMessage('Taking a break for {time}', 15)).toBe('Taking a break for 15 mins');
    expect(breakMessage('Unavailable for {time}', 60)).toBe('Unavailable for 1 hr');
    expect(breakMessage('Taking a break due to electricity gone', 30)).toBe('Taking a break due to electricity gone');
  });
});
