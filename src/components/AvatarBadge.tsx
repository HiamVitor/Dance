import {
  Crown,
  Diamond,
  Disc3,
  Flame,
  Heart,
  Star,
  Waves,
  Zap,
} from 'lucide-react';

interface AvatarBadgeProps {
  color: string;
  icon: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function AvatarBadge({ color, icon, size = 'md', className = '' }: AvatarBadgeProps) {
  const sizeClass =
    size === 'sm' ? 'h-8 w-8 rounded-lg' : size === 'lg' ? 'h-14 w-14 rounded-2xl' : 'h-11 w-11 rounded-xl';
  const iconSize = size === 'sm' ? 16 : size === 'lg' ? 26 : 20;

  const renderIcon = () => {
    switch (icon) {
      case 'bolt':
        return <Zap size={iconSize} strokeWidth={2.2} />;
      case 'flame':
        return <Flame size={iconSize} strokeWidth={2.2} />;
      case 'disc':
        return <Disc3 size={iconSize} strokeWidth={2.2} />;
      case 'heart':
        return <Heart size={iconSize} strokeWidth={2.2} />;
      case 'crown':
        return <Crown size={iconSize} strokeWidth={2.2} />;
      case 'wave':
        return <Waves size={iconSize} strokeWidth={2.2} />;
      case 'diamond':
        return <Diamond size={iconSize} strokeWidth={2.2} />;
      default:
        return <Star size={iconSize} strokeWidth={2.2} />;
    }
  };

  return (
    <div
      className={`${sizeClass} shrink-0 flex items-center justify-center text-[#0B0D12] font-semibold ${className}`}
      style={{ backgroundColor: color }}
      aria-hidden="true"
    >
      {renderIcon()}
    </div>
  );
}
