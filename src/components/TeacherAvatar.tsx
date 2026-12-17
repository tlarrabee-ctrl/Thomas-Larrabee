import { useState } from "react";
import { GraduationCap } from "lucide-react";

interface TeacherAvatarProps {
  size?: "sm" | "md" | "lg";
  className?: string;
}

const AVATAR_SRC =
  "/src/assets/images/professor_english_avatar_1796160145594.jpg";

export function TeacherAvatar({
  size = "md",
  className = "",
}: TeacherAvatarProps) {
  const [hasError, setHasError] = useState(false);

  const sizeClasses =
    size === "sm"
      ? "w-10 h-10 rounded-full"
      : size === "lg"
        ? "w-24 h-24 rounded-2xl"
        : "w-11 h-11 rounded-full";

  if (hasError) {
    return (
      <div
        className={`${sizeClasses} bg-blue-50 border border-blue-200 text-blue-700 flex items-center justify-center shrink-0 ${className}`}
        aria-label="Professor English"
      >
        <GraduationCap className={size === "lg" ? "w-10 h-10" : "w-5 h-5"} />
      </div>
    );
  }

  return (
    <img
      src={AVATAR_SRC}
      alt="Professor English, a friendly American male English teacher"
      referrerPolicy="no-referrer"
      onError={() => setHasError(true)}
      className={`${sizeClasses} object-cover object-top border border-slate-200 bg-slate-100 shrink-0 ${className}`}
    />
  );
}
