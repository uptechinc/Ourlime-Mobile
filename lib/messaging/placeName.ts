/** A place known only by name, with a link that looks it up on a map. The same text as on the website. */
export const placeNameText = (name: string): string => `Location: ${name}\nhttps://www.google.com/maps/search/?api=1&query=${encodeURIComponent(name)}`;
