interface UserAvatarProps {
  username: string;
  displayName?: string;
  avatarDataUrl?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  unreadCount?: number;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<UserAvatarProps['size']>, string> = {
  xs: 'h-7 w-7 text-[11px]',
  sm: 'h-8 w-8 text-xs',
  md: 'h-9 w-9 text-xs',
  lg: 'h-14 w-14 text-lg',
  xl: 'h-24 w-24 text-2xl',
};

const SAFE_RASTER_DATA_URL = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

function getInitials(username: string, displayName?: string): string {
  const source = (displayName?.trim() || username.trim() || 'U').replace(/[^A-Za-zÀ-ÿ0-9\s]+/g, ' ');
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function UserAvatar({
  username,
  displayName,
  avatarDataUrl,
  size = 'sm',
  unreadCount = 0,
  className = '',
}: UserAvatarProps) {
  const safeSrc =
    avatarDataUrl && SAFE_RASTER_DATA_URL.test(avatarDataUrl) ? avatarDataUrl : '';
  const initials = getInitials(username, displayName);

  return (
    <span className={`relative inline-flex shrink-0 ${className}`}>
      {safeSrc ? (
        <img
          src={safeSrc}
          alt={displayName?.trim() || username}
          className={`${SIZE_CLASSES[size]} rounded-full border border-[var(--app-border-strong)] object-cover`}
        />
      ) : (
        <span
          aria-hidden="true"
          className={`${SIZE_CLASSES[size]} inline-flex items-center justify-center rounded-full border border-blue-200/80 bg-blue-50 font-display font-semibold tracking-wide text-blue-700 dark:border-blue-800/60 dark:bg-blue-950/50 dark:text-blue-300`}
        >
          {initials}
        </span>
      )}

      {unreadCount > 0 && (
        <span
          aria-label={`${unreadCount} notificaciones sin leer`}
          className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-600 px-1 font-mono text-[10px] font-bold leading-none text-white ring-2 ring-[var(--app-bg)]"
        >
          {unreadCount > 9 ? '9+' : unreadCount}
        </span>
      )}
    </span>
  );
}
