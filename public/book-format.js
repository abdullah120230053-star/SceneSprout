export const minDesigns = 12;
export const maxDesigns = 60;
export const kdpMinPages = 24;

export function minimumDesigns(layout) {
  return layout === 'double' ? kdpMinPages : minDesigns;
}

export function designRangeMessage(layout) {
  return 'Choose ' + minimumDesigns(layout) + ' to ' + maxDesigns + ' coloring designs for this layout.';
}

export function validDesignCount(count, layout) {
  return Number.isInteger(count) && count >= minimumDesigns(layout) && count <= maxDesigns;
}

export function pageCount({ count, layout }) {
  return layout === 'double' ? count + count % 2 : count * 2;
}
