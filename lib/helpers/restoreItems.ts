type Item = { id: string };

/**
 * Puts items that were taken out of a list back between the same neighbours. `before` is the list as it was, and
 * `isRemoved` says which of its items to bring back; everything else in `current` stays as it is now.
 */
export function restoreItems<TItem extends Item>(current: readonly TItem[], before: readonly TItem[], isRemoved: (item: TItem) => boolean): TItem[] {
  const restored = [...current];
  before.forEach((item, position) => {
    if (!isRemoved(item) || restored.some(({ id }) => id === item.id)) return;
    let after = -1;
    for (let index = position - 1; index >= 0 && after < 0; index -= 1) after = restored.findIndex(({ id }) => id === before[index].id);
    restored.splice(after + 1, 0, item);
  });
  return restored;
}
