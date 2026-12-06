const CATEGORY_ACCENT_VARIANTS = {
  'web-development': 'web',
  'artificial-intelligence': 'ai',
  'cloud-and-devops': 'devops',
  'data-science-and-analytics': 'data',
};

/**
 * Map a category slug to a CSS accent modifier without hardcoding catalog entities.
 */
export function getCategoryAccentModifier(slug) {
  return CATEGORY_ACCENT_VARIANTS[slug] || 'default';
}

/**
 * Format derived career duration estimates cleanly for learners.
 */
export function formatEstimatedEffort(estimatedHours, estimatedMinutes) {
  if (typeof estimatedHours === 'number' && Number.isFinite(estimatedHours)) {
    const rounded = Number.isInteger(estimatedHours)
      ? String(estimatedHours)
      : estimatedHours.toFixed(1);
    return `~${rounded} hrs self-paced`;
  }
  if (typeof estimatedMinutes === 'number' && Number.isFinite(estimatedMinutes)) {
    return `~${Math.max(1, Math.round(estimatedMinutes / 60))} hrs self-paced`;
  }
  return 'Self-paced estimate';
}

/**
 * Format count labels with correct singular/plural grammar.
 */
export function formatCountLabel(count, singular, plural) {
  return `${count} ${count === 1 ? singular : plural}`;
}
