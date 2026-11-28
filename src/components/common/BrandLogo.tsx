type Props = { variant?: 'sm' | 'md' | 'lg'; showName?: boolean; className?: string };
export function BrandLogo({ variant = 'md', showName = false, className = '' }: Props) {
  const size = variant === 'sm' ? 38 : variant === 'lg' ? 56 : 46;
  return <div className={`inline-flex items-center gap-3 ${className}`}>
    <img src={`${import.meta.env.BASE_URL}logo70.png`} alt="Логотип РПТК 70 лет" width={size} height={size} style={{width:size,height:size,objectFit:'contain'}} />
    {showName && <span className="font-bold tracking-tight text-[#123a70] text-lg">Reflect_Codex</span>}
  </div>;
}
