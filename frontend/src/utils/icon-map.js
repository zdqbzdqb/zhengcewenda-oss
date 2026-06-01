/**
 * Icon Map Utility
 * Maps emoji characters to UnoCSS/Heroicons icon names
 * Project: ???????????????
 * 
 * Usage:
 *   import { getIcon } from '@/utils/icon-map'
 *   const iconName = getIcon('??') // returns 'document'
 */

/**
 * Emoji to Icon Name Mapping
 * Based on Element Plus icons (already registered globally in main.js)
 * and UnoCSS/Heroicons naming conventions
 */
const EMOJI_TO_ICON_MAP = {
  // === Document & File Icons ===
  '??': 'document',
  '??': 'document-copy',
  '??': 'tickets',
  '??': 'edit',
  '??': 'paperclip',
  '??': 'link',
  '????: 'folder',
  '??': 'folder-opened',
  '??': 'news',
  '??': 'reading',
  '??': 'book',
  '??': 'document-remove',

  // === Navigation & UI Icons ===
  '??': 'home-filled',
  '??': 'office-building',
  '????: 'building',
  '????: 'government',
  '??': 'hospital',
  '??': 'bank',
  '??': 'school',
  '??': 'store',
  '??': 'hotel',
  '??': 'factory',

  // === Action Icons ===
  '??: 'plus',
  '??: 'minus',
  '???': 'edit',
  '????: 'delete',
  '??': 'search',
  '??': 'search',
  '??': 'zoom-in',
  '??': 'zoom-out',
  '??': 'upload',
  '??': 'download',
  '???': 'top',
  '???': 'bottom',
  '???': 'back',
  '???': 'right',
  '???': 'refresh-left',
  '???': 'refresh-right',
  '??': 'refresh',
  '???': 'setting',
  '??': 'tool',
  '??': 'hammer',
  '??': 'link',
  '??': 'paperclip',
  '??': 'connection',
  '????: 'view',
  '????: 'eye',
  '??': 'lock',
  '??': 'unlock',
  '??': 'key',
  '??': 'user',
  '??': 'users',
  '??????: 'avatar',
  '??: 'circle-plus',
  '??: 'circle-minus',
  '???': 'close',
  '??: 'check',
  '??: 'close-bold',
  '???': 'warning',
  '???': 'info-filled',
  '???': 'information',

  // === Communication Icons ===
  '??': 'chat-dot-round',
  '??': 'chat-line-round',
  '??': 'message',
  '??': 'message',
  '??': 'Promotion',
  '??': 'phone',
  '???': 'phone',
  '??': 'telephone',
  '??': 'signal',
  '??': 'wifi',
  '??': 'mobile',
  '??': 'iphone',
  '??': 'monitor',
  '????: 'desktop',
  '???': 'keyboard',

  // === Business & Finance Icons ===
  '??': 'money',
  '??': 'cash',
  '??': 'credit-card',
  '??': 'trend-charts',
  '??': 'data-analysis',
  '??': 'data-line',
  '??': 'data-line',
  '??': 'calendar',
  '??': 'calendar',
  '????: 'date',
  '??: 'clock',
  '???': 'timer',
  '???': 'timer',
  '??: 'timer',
  '??: 'stopwatch',
  '??': 'location',
  '??': 'location-information',
  '????: 'map',
  '??': 'global',
  '??': 'world',

  // === Status & Feedback Icons ===
  '??: 'circle-check',
  '??: 'circle-close',
  '???': 'warning-filled',
  '??: 'question-filled',
  '???': 'info-filled',
  '??': 'bell',
  '??': 'bell',
  '??': 'megaphone',
  '??': 'aim',
  '??': 'rocket',
  '??: 'lightning',
  '??': 'fire',
  '??': 'lightbulb',
  '??': 'star',
  '??: 'star',
  '??: 'star-filled',
  '??': 'trophy',
  '????: 'medal',
  '????: 'reminder',
  '??': 'list',
  '??': 'document',
  '??': 'receiving',
  '??': 'tickets',
  '??': 'ticket',
  '????: 'price-tag',
  '????: 'tag',
  '??': 'bookmark',
  '??': 'paper-attachment',
  '??': 'link',
  '??': 'connection',

  // === Data & Technology Icons ===
  '????: 'archive',
  '??': 'box',
  '??': 'mail',
  '??': 'mail-open',
  '??': 'mail',
  '????: 'files',
  '????: 'folder',
  '??': 'folder-opened',
  '??': 'folder-add',
  '??': 'lock',
  '??': 'lock',
  '??': 'unlock',
  '????: 'shield',
  '????: 'shield-check',
  '????: 'safety',
  '??': 'key',
  '??': 'key',
  '??': 'floppy-disk',
  '??': 'cd',
  '??': 'disc',
  '????: 'mouse',
  '????: 'monitor',
  '???': 'keyboard',
  '??': 'camera',
  '??': 'video-camera',
  '??': 'video-camera',
  '??': 'television',
  '??': 'radio',
  '??': 'music',
  '??': 'music',
  '??': 'microphone',
  '??': 'headset',
  '??': 'volume',
  '??': 'volume',
  '??': 'speaker',

  // === Workflow & Process Icons ===
  '???': 'setting',
  '??: 'lightning',
  '??': 'sort',
  '??': 'repeat',
  '??': 'repeat',
  '???': 'video-play',
  '???': 'video-pause',
  '???': 'video-stop',
  '???': 'video-recording',
  '???': 'skip-right',
  '???': 'skip-left',
  '??: 'forward',
  '??: 'backward',
  '??': 'refresh-right',
  '??': 'refresh',
  '??': 'back',
  '??': 'back',
  '??': 'next',
  '??': 'last',

  // === Approval & Status Icons ===
  '??: 'select',
  '??: 'close',
  '??: 'loading',
  '??: 'clock',
  '??': 'refresh',
  '??': 'refresh',
  '??: 'check',
  '??: 'check',
  '??: 'check-bold',
  '??: 'close-bold',
  '??: 'close',
  '??: 'warning',
  '??: 'question',

  // === Miscellaneous ===
  '??': 'gift',
  '??': 'ribbon',
  '??': 'medal',
  '????: 'reminder',
  '??': 'pushpin',
  '??': 'location',
  '????: 'map',
  '??': 'compass',
  '??': 'telescope',
  '??': 'microscope',
  '??': 'test-tube',
  '??': 'petri',
  '??': ' DNA',
  '??': 'virus',
  '??': 'medicine',
  '??': 'stethoscope',
  '??': 'x-ray',
  '??': 'hospital',
  '??': 'ambulance',
  '??': 'fire',
  '??': 'police',
  '???': 'scale',
  '???': 'balance',
  '????: 'compression',
  '??': 'paper-attachment',
  '??': 'ruler',
  '??': '???',
  '???': 'scissors',
  '???': 'pencil',
  '??': 'pen',
  '??': 'edit-pen',
  '???': 'edit-pen',
  '??': 'brush',
  '??': 'paint-brush',
  '??': 'document-edit',
};

/**
 * Get the icon name for a given emoji
 * @param {string} emoji - The emoji character
 * @returns {string} The corresponding icon name, or null if not found
 */
export function getIcon(emoji) {
  return EMOJI_TO_ICON_MAP[emoji] || null;
}

/**
 * Get all available emoji-to-icon mappings
 * @returns {Object} The complete mapping object
 */
export function getIconMap() {
  return { ...EMOJI_TO_ICON_MAP };
}

/**
 * Check if an emoji has a mapped icon
 * @param {string} emoji - The emoji character
 * @returns {boolean} Whether a mapping exists
 */
export function hasIcon(emoji) {
  return emoji in EMOJI_TO_ICON_MAP;
}

/**
 * Get icon name with fallback
 * @param {string} emoji - The emoji character
 * @param {string} fallback - Fallback icon name (default: 'document')
 * @returns {string} The icon name or fallback
 */
export function getIconOrFallback(emoji, fallback = 'document') {
  return getIcon(emoji) || fallback;
}

// Export as default for convenience
export default {
  getIcon,
  getIconMap,
  hasIcon,
  getIconOrFallback,
};
