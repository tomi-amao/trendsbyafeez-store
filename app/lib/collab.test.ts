import {describe, expect, it} from 'vitest';
import {collabShortName, getCollab} from './collab';

const product = (
  tags: string[],
  partner?: string | null,
  color?: string | null,
) => ({
  tags,
  collabPartner: partner === undefined ? null : {value: partner},
  collabColor: color === undefined ? null : {value: color},
});

describe('collabShortName', () => {
  it('uses initials for multi-word partners', () => {
    expect(collabShortName('COCO CREATIVE HOUSE')).toBe('CCH');
    expect(collabShortName('  coco   creative house ')).toBe('CCH');
  });

  it('uses the name itself for a single word', () => {
    expect(collabShortName('Nike')).toBe('NIKE');
  });
});

describe('getCollab', () => {
  it('builds the tag, partner line and colour for a COLLAB product', () => {
    expect(getCollab(product(['COLLAB', 'NEW ARRIVAL'], 'COCO CREATIVE HOUSE', '#b4471f'))).toEqual({
      partner: 'COCO CREATIVE HOUSE',
      tag: 'TBA × CCH',
      line: 'TBA × COCO CREATIVE HOUSE',
      color: '#B4471F',
    });
  });

  it('matches the tag case-insensitively and uppercases the partner', () => {
    expect(getCollab(product(['collab'], 'Coco Creative House', '#B4471F'))?.line).toBe(
      'TBA × COCO CREATIVE HOUSE',
    );
  });

  it('needs both the COLLAB tag and a partner', () => {
    expect(getCollab(product(['NEW ARRIVAL'], 'COCO CREATIVE HOUSE', '#B4471F'))).toBeNull();
    expect(getCollab(product(['COLLAB'], null, '#B4471F'))).toBeNull();
    expect(getCollab(product(['COLLAB'], '   ', '#B4471F'))).toBeNull();
    expect(getCollab(undefined)).toBeNull();
  });

  it('falls back to dark text when the colour is missing or invalid', () => {
    expect(getCollab(product(['COLLAB'], 'NIKE'))?.color).toBe('#111111');
    expect(getCollab(product(['COLLAB'], 'NIKE', 'orange'))?.color).toBe('#111111');
  });
});
