import { expect, test } from 'bun:test';
import { placeNameText } from './placeName.ts';

test('a typed place goes out with a map search link', () => {
  expect(placeNameText('Maracas Bay & grill')).toBe('Location: Maracas Bay & grill\nhttps://www.google.com/maps/search/?api=1&query=Maracas%20Bay%20%26%20grill');
});
