import { useEffect, useState } from "react";
import type { AboutInfo, ExternalLink } from "../../shared/api";
import appIconDark from "./app-icon-dark.png";
import appIcon from "./app-icon.png";
import { WindowChrome } from "./controls";
import { useTheme } from "./theme";

/** The Mavericks About panel's layout, with links to the author's website, the source and the license. */
export function AboutWindow() {
  const [info, setInfo] = useState<AboutInfo | null>(null);
  const { dark } = useTheme();

  useEffect(() => {
    document.title = "About Music Title Cleaner";
    let cancelled = false;
    void window.musicNormalizer.getAboutInfo().then((value) => { if (!cancelled) setInfo(value); });
    return () => { cancelled = true; };
  }, []);

  const link = (target: ExternalLink, text: string) => (
    <a href="#" className="about-link" onClick={(event) => { event.preventDefault(); void window.musicNormalizer.openLink(target); }}>{text}</a>
  );

  return (
    <div className="window about">
      <WindowChrome title="" titleOnly canMinimize={false} canZoom={false} />
      <main className="about-content">
        <img className="about-icon" src={dark ? appIconDark : appIcon} width={64} height={64} alt="" draggable={false} />
        <h1 className="about-name">{info?.name ?? "Music Title Cleaner"}</h1>
        <p className="about-version">{info ? `Version ${info.version}${info.build ? ` (${info.build})` : ""}` : "\u00a0"}</p>
        <div className="about-credits">
          <p>Made by Martin Rusetski</p>
          <p>{link("website", "martinrusetski.com")}</p>
          <p>{link("source", "Source code on GitHub")}</p>
          <p className="about-license">Free under the {link("license", "MIT License")}</p>
        </div>
        <p className="about-copyright">{info?.copyright ?? "\u00a0"}</p>
      </main>
    </div>
  );
}
