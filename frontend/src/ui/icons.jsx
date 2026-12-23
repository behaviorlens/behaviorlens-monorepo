import { forwardRef } from 'react';
import {
  AppWindow, ArrowDown, ArrowDownUp, ArrowUp, ArrowUpDown, Bookmark, Check, ChevronDown,
  ChevronLeft, ChevronRight, ChevronsUpDown, ClipboardCheck, ClipboardList, Clock, ClockFading, Copy, EllipsisVertical, ExternalLink, Eye, EyeOff, FastForward, FileCode, FilePen,
  Flag, Funnel, Globe, Hourglass, House, Info, Keyboard, Link, LogOut, Maximize2, MessageSquareText,
  Minimize2, Minus, Monitor, MousePointerClick, Pause, PencilLine, Play, Plus, Reply, RotateCcw,
  Search, Send, Shield, SlidersHorizontal, Target, Trash2, UserCheck, UserPlus, Users, Video, WandSparkles,
  Wifi, Wrench, X, ZoomIn
} from 'lucide-react';

// The dashboard's icon names mapped onto lucide-react. "Filled" icons whose
// meaning depends on a solid shape (play, pause, bookmark, flag) are filled.
const solid = Icon => forwardRef(function SolidIcon(props, ref) {
  return <Icon ref={ref} fill="currentColor" {...props} />;
});

export const IconAngleDown = ChevronDown;
export const IconAngleLeft = ChevronLeft;
export const IconAngleRight = ChevronRight;
export const IconArrowRightFromBracket = LogOut;
export const IconArrowDown = ArrowDown;
export const IconArrowPointerClickFilled = MousePointerClick;
export const IconArrowRotateLeft = RotateCcw;
export const IconArrowUp = ArrowUp;
export const IconArrowsSwitchVertical = ArrowDownUp;
export const IconArrowsSwitchVerticalReverse = ArrowUpDown;
export const IconArrowsUpDown = ArrowUpDown;
export const IconBookmark = Bookmark;
export const IconBookmarkFilled = solid(Bookmark);
export const IconBrowserFilled = AppWindow;
export const IconCheck = Check;
export const IconChevronDown = ChevronDown;
export const IconChevronsUpDown = ChevronsUpDown;
export const IconClipboardCheck = ClipboardCheck;
export const IconClipboardList = ClipboardList;
export const IconClock = Clock;
export const IconClockEllipsis = ClockFading;
export const IconCompress = Minimize2;
export const IconCopyFilled = Copy;
export const IconDesktop = Monitor;
export const IconDesktopFilled = Monitor;
export const IconEllipsisVertical = EllipsisVertical;
export const IconExpand = Maximize2;
export const IconExternalLink = ExternalLink;
export const IconEye = Eye;
export const IconEyeSlash = EyeOff;
export const IconFastForward = FastForward;
export const IconFastForwardFilled = solid(FastForward);
export const IconFilePencilFilled = FilePen;
export const IconFlagFilled = solid(Flag);
export const IconFormCodeFilled = FileCode;
export const IconFunnelFilled = Funnel;
export const IconGlobeArrowPointerSimpleFilled = Globe;
export const IconHourglassHalf = Hourglass;
export const IconHourglassHalfFilled = Hourglass;
export const IconHouseFilled = House;
export const IconInfoCircle = Info;
export const IconKeyboard = Keyboard;
export const IconLinkDiagonal = Link;
export const IconMagnifyingGlass = Search;
export const IconMagnifyingGlassPlus = ZoomIn;
export const IconNotificationTextFilled = MessageSquareText;
export const IconPaperPlaneFilled = Send;
export const IconPauseFilled = solid(Pause);
export const IconPencilLine = PencilLine;
export const IconPencilLineFilled = PencilLine;
export const IconPlayFilled = solid(Play);
// Keep Plus at a crisp 2px stroke at every icon size so it doesn't anti-alias pale on blue buttons.
// The click icon crossed out: lucide has no such icon.
export const IconArrowPointerClickOff = forwardRef(function IconArrowPointerClickOff(props, ref) {
  return (
    <svg
      ref={ref}
      viewBox="0 0 24 24"
      width="24"
      height="24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M14 4.1 12 6M5.1 8l-2.9-.8M6 12l-1.9 2M7.2 2.2 8 5.1M9.037 9.69a.498.498 0 0 1 .653-.653l11 4.5a.5.5 0 0 1-.074.949l-4.349 1.041a1 1 0 0 0-.74.739l-1.04 4.35a.5.5 0 0 1-.95.074z" />
      <path d="M20 4 4 20" />
    </svg>
  );
});

export const IconPlus = forwardRef(function IconPlus(props, ref) {
  return <Plus ref={ref} strokeWidth={2} absoluteStrokeWidth {...props} />;
});
export const IconShield = Shield;
export const IconSliders = SlidersHorizontal;
export const IconTarget = Target;
export const IconTrashFilled = Trash2;
export const IconTurnArrowLeftFilled = Reply;
export const IconUserCheckFilled = UserCheck;
export const IconUserPlusFilled = UserPlus;
export const IconUsersFilled = Users;
export const IconVideoFilled = Video;
export const IconWandMagicFilled = WandSparkles;
export const IconWifi = Wifi;
export const IconWrenchScrewdriver = Wrench;
export const IconXmark = X;
export const IconMinus = Minus;
