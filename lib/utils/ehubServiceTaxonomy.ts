/**
 * eHub service taxonomy (Round 3, flag `providerProjections`). Stable IDs for the services professionals offer, so
 * discovery can filter by category with an index instead of comparing free text. A seller's free-text service maps
 * to an ID only when it is exactly a category's label or a listed synonym (after normalising case, punctuation and
 * "&"); anything else stays free text and is still searchable. IDs are stable: never rename or reuse one; retire a
 * category by leaving it out of pickers. The app keeps an identical copy in Ourlime-Mobile/lib/utils/ehubServiceTaxonomy.ts.
 */
export type EHubServiceCategory = {
  /** Stable ID: '<parent>' for a group, '<parent>.<child>' for a category. */
  id: string;
  label: string;
  /** The group's ID, or null for a group. */
  parent: string | null;
  synonyms: readonly string[];
};

export const EHUB_SERVICE_TAXONOMY_VERSION = 1;

export const EHUB_SERVICE_TAXONOMY: readonly EHubServiceCategory[] = [
  { id: 'home', label: 'Home services', parent: null, synonyms: ['home maintenance', 'home repairs'] },
  { id: 'home.plumbing', label: 'Plumbing', parent: 'home', synonyms: ['plumber', 'plumbers', 'plumbing services', 'plumbing repairs'] },
  { id: 'home.electrical', label: 'Electrical', parent: 'home', synonyms: ['electrician', 'electricians', 'electrical work', 'electrical services'] },
  { id: 'home.carpentry', label: 'Carpentry', parent: 'home', synonyms: ['carpenter', 'carpenters', 'joinery'] },
  { id: 'home.painting', label: 'Painting and decorating', parent: 'home', synonyms: ['painting', 'painter', 'house painting', 'painting services'] },
  { id: 'home.cleaning', label: 'Cleaning', parent: 'home', synonyms: ['cleaner', 'cleaners', 'house cleaning', 'cleaning services', 'janitorial services'] },
  { id: 'home.landscaping', label: 'Landscaping and gardening', parent: 'home', synonyms: ['landscaping', 'gardening', 'gardener', 'lawn care', 'yard work'] },
  { id: 'home.air-conditioning', label: 'Air conditioning', parent: 'home', synonyms: ['ac repair', 'ac servicing', 'air conditioning repair', 'hvac', 'a c repair'] },
  { id: 'home.masonry', label: 'Masonry and tiling', parent: 'home', synonyms: ['masonry', 'mason', 'tiling', 'tiler', 'tile work'] },
  { id: 'home.pest-control', label: 'Pest control', parent: 'home', synonyms: ['exterminator', 'pest control services'] },
  { id: 'home.appliance-repair', label: 'Appliance repair', parent: 'home', synonyms: ['appliance repairs', 'appliance technician'] },

  { id: 'auto', label: 'Automotive', parent: null, synonyms: ['automotive services'] },
  { id: 'auto.mechanic', label: 'Vehicle repair', parent: 'auto', synonyms: ['mechanic', 'mechanics', 'auto repair', 'car repair', 'vehicle servicing'] },
  { id: 'auto.detailing', label: 'Car detailing', parent: 'auto', synonyms: ['detailing', 'car wash', 'auto detailing'] },
  { id: 'auto.bodywork', label: 'Body work and spray painting', parent: 'auto', synonyms: ['body work', 'bodywork', 'spray painting', 'panel beating'] },

  { id: 'beauty', label: 'Beauty and personal care', parent: null, synonyms: ['beauty', 'personal care'] },
  { id: 'beauty.hair', label: 'Hair', parent: 'beauty', synonyms: ['hairdresser', 'hair stylist', 'hairstylist', 'barber', 'barbering', 'hair styling'] },
  { id: 'beauty.nails', label: 'Nails', parent: 'beauty', synonyms: ['nail technician', 'manicure', 'pedicure', 'nail services'] },
  { id: 'beauty.makeup', label: 'Makeup', parent: 'beauty', synonyms: ['makeup artist', 'make up', 'make up artist', 'mua'] },
  { id: 'beauty.spa', label: 'Spa and massage', parent: 'beauty', synonyms: ['massage', 'massage therapy', 'spa', 'spa services'] },

  { id: 'health', label: 'Health and fitness', parent: null, synonyms: ['health', 'fitness', 'wellness'] },
  { id: 'health.fitness', label: 'Personal training', parent: 'health', synonyms: ['personal trainer', 'fitness training', 'fitness coach'] },
  { id: 'health.nutrition', label: 'Nutrition', parent: 'health', synonyms: ['nutritionist', 'dietitian', 'meal planning'] },

  { id: 'events', label: 'Events', parent: null, synonyms: ['event services', 'events services'] },
  { id: 'events.catering', label: 'Catering', parent: 'events', synonyms: ['caterer', 'caterers', 'catering services'] },
  { id: 'events.photography', label: 'Photography', parent: 'events', synonyms: ['photographer', 'photographers', 'photo shoots', 'photoshoot'] },
  { id: 'events.videography', label: 'Videography', parent: 'events', synonyms: ['videographer', 'video production'] },
  { id: 'events.dj', label: 'DJ and music', parent: 'events', synonyms: ['dj', 'djs', 'disc jockey', 'live music', 'band'] },
  { id: 'events.planning', label: 'Event planning and decor', parent: 'events', synonyms: ['event planning', 'event planner', 'decor', 'decorating', 'event decor'] },
  { id: 'events.baking', label: 'Cakes and baking', parent: 'events', synonyms: ['baker', 'baking', 'cakes', 'custom cakes'] },

  { id: 'education', label: 'Education and tutoring', parent: null, synonyms: ['education'] },
  { id: 'education.tutoring', label: 'Tutoring', parent: 'education', synonyms: ['tutor', 'tutors', 'lessons', 'private lessons', 'extra lessons'] },
  { id: 'education.music-lessons', label: 'Music lessons', parent: 'education', synonyms: ['music teacher', 'piano lessons', 'guitar lessons'] },
  { id: 'education.languages', label: 'Language lessons', parent: 'education', synonyms: ['language tutor', 'spanish lessons', 'french lessons'] },

  { id: 'professional', label: 'Professional services', parent: null, synonyms: ['business services'] },
  { id: 'professional.accounting', label: 'Accounting and bookkeeping', parent: 'professional', synonyms: ['accounting', 'accountant', 'bookkeeping', 'bookkeeper', 'tax preparation'] },
  { id: 'professional.legal', label: 'Legal services', parent: 'professional', synonyms: ['lawyer', 'attorney', 'attorney at law', 'legal advice'] },
  { id: 'professional.consulting', label: 'Consulting', parent: 'professional', synonyms: ['consultant', 'business consulting'] },
  { id: 'professional.real-estate', label: 'Real estate', parent: 'professional', synonyms: ['realtor', 'real estate agent', 'property management'] },

  { id: 'tech', label: 'Technology', parent: null, synonyms: ['tech services', 'it services'] },
  { id: 'tech.computer-repair', label: 'Computer and phone repair', parent: 'tech', synonyms: ['computer repair', 'phone repair', 'laptop repair', 'it support'] },
  { id: 'tech.web-design', label: 'Web and app development', parent: 'tech', synonyms: ['web design', 'web development', 'website design', 'app development', 'software development'] },

  { id: 'creative', label: 'Creative services', parent: null, synonyms: ['creative'] },
  { id: 'creative.graphic-design', label: 'Graphic design', parent: 'creative', synonyms: ['graphic designer', 'logo design', 'branding'] },
  { id: 'creative.tailoring', label: 'Tailoring and alterations', parent: 'creative', synonyms: ['tailor', 'seamstress', 'alterations', 'dressmaking', 'sewing'] },
  { id: 'creative.printing', label: 'Printing', parent: 'creative', synonyms: ['printing services', 'screen printing', 't shirt printing'] },

  { id: 'transport', label: 'Moving and transport', parent: null, synonyms: ['transport', 'transportation'] },
  { id: 'transport.moving', label: 'Moving', parent: 'transport', synonyms: ['movers', 'moving services', 'removals'] },
  { id: 'transport.delivery', label: 'Errands and delivery', parent: 'transport', synonyms: ['errands', 'delivery services', 'courier services'] },

  { id: 'care', label: 'Care services', parent: null, synonyms: [] },
  { id: 'care.pet', label: 'Pet care', parent: 'care', synonyms: ['pet grooming', 'dog grooming', 'pet sitting', 'dog walking'] },
  { id: 'care.elderly', label: 'Elderly care', parent: 'care', synonyms: ['caregiver', 'elder care', 'home care'] },
];

/** Lower case, "&" as "and", punctuation as single spaces. */
export function normalizeEHubServiceName(value: string): string {
  return value.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
}

const CATEGORY_BY_NAME = new Map<string, string>(EHUB_SERVICE_TAXONOMY.flatMap((category) => [category.label, ...category.synonyms]
  .map((name) => [normalizeEHubServiceName(name), category.id] as const)));

export function getEHubServiceCategory(id: string): EHubServiceCategory | null {
  return EHUB_SERVICE_TAXONOMY.find((category) => category.id === id) ?? null;
}

export function isEHubServiceCategoryId(value: unknown): value is string {
  return typeof value === 'string' && EHUB_SERVICE_TAXONOMY.some((category) => category.id === value);
}

/** The category ID one free-text service means, or null when it is not exactly a label or synonym. */
export function matchEHubServiceCategoryId(name: string): string | null {
  return CATEGORY_BY_NAME.get(normalizeEHubServiceName(name)) ?? null;
}

/**
 * The category IDs these free-text services mean, each with its group, in taxonomy order. Choosing a group in
 * discovery therefore finds providers of any category in it.
 */
export function matchEHubServiceCategoryIds(names: readonly string[]): string[] {
  const ids = new Set<string>();
  for (const name of names) {
    const id = matchEHubServiceCategoryId(name);
    if (!id) continue;
    ids.add(id);
    const parent = getEHubServiceCategory(id)?.parent;
    if (parent) ids.add(parent);
  }
  return EHUB_SERVICE_TAXONOMY.map((category) => category.id).filter((id) => ids.has(id));
}

/** Groups with their categories, for pickers. */
export function getEHubServiceTaxonomyGroups(): { group: EHubServiceCategory; categories: EHubServiceCategory[] }[] {
  return EHUB_SERVICE_TAXONOMY.filter((category) => category.parent === null)
    .map((group) => ({ group, categories: EHUB_SERVICE_TAXONOMY.filter((category) => category.parent === group.id) }));
}
