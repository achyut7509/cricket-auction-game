import { cn } from "@/lib/utils";

export function PageHeader({ eyebrow, title, description, actions, className }) {
    return (
        <div className={cn("mb-7 flex flex-wrap items-end justify-between gap-4", className)}>
            <div>
                {eyebrow ? (
                    <p className="text-[11px] uppercase tracking-[0.18em] text-primary">{eyebrow}</p>
                ) : null}
                <h1 className="mt-1.5 font-display text-2xl font-semibold tracking-tight sm:text-[28px]">{title}</h1>
                {description ? (
                    <p className="mt-2 max-w-2xl text-[13.5px] leading-relaxed text-muted-foreground">{description}</p>
                ) : null}
            </div>
            {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
        </div>
    );
}

export function StatTile({ label, value, hint, icon: Icon, accent = false }) {
    return (
        <div className="rounded-xl border border-border/70 bg-card/60 px-4 py-3.5">
            <div className="flex items-center justify-between">
                <p className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground">{label}</p>
                {Icon ? <Icon className={cn("h-3.5 w-3.5", accent ? "text-accent" : "text-muted-foreground/70")} /> : null}
            </div>
            <p className={cn("mt-2 font-display text-xl font-semibold num", accent && "text-accent")}>{value}</p>
            {hint ? <p className="mt-0.5 text-[11px] text-muted-foreground">{hint}</p> : null}
        </div>
    );
}

export function EmptyState({ icon: Icon, title, description, action }) {
    return (
        <div className="rounded-xl border border-dashed border-border/80 bg-card/30 px-6 py-14 text-center">
            {Icon ? <Icon className="mx-auto h-6 w-6 text-muted-foreground/60" /> : null}
            <p className="mt-3 font-heading text-sm font-semibold">{title}</p>
            {description ? <p className="mx-auto mt-1.5 max-w-sm text-[13px] text-muted-foreground">{description}</p> : null}
            {action ? <div className="mt-5 flex justify-center">{action}</div> : null}
        </div>
    );
}

export function SectionCard({ title, subtitle, actions, children, className, bodyClassName }) {
    return (
        <section className={cn("overflow-hidden rounded-xl border border-border/70 bg-card/50", className)}>
            {(title || actions) && (
                <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 px-4 py-3">
                    <div>
                        <h2 className="font-heading text-[13px] font-semibold uppercase tracking-[0.1em] text-foreground/90">{title}</h2>
                        {subtitle ? <p className="mt-0.5 text-[11.5px] text-muted-foreground">{subtitle}</p> : null}
                    </div>
                    {actions}
                </header>
            )}
            <div className={cn("p-4", bodyClassName)}>{children}</div>
        </section>
    );
}