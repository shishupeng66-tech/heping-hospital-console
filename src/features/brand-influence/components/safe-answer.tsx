'use client';
import { Fragment } from 'react';
import styles from './brand-dashboard.module.css';
export function Highlight({ text, keyword }: { text: string; keyword: string }) {
  if (!keyword) return <>{text}</>;
  return (
    <>
      {text.split(keyword).map((part, i) => (
        <Fragment key={i}>
          {i > 0 && <mark className={styles.hit}>{keyword}</mark>}
          {part}
        </Fragment>
      ))}
    </>
  );
}
function Inline({ text, keyword }: { text: string; keyword: string }) {
  // React text nodes escape HTML; no raw HTML, remote images or executable embeds.
  const tokens = text.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\([^)]*\))/g);
  return (
    <>
      {tokens.map((token, i) => {
        if (token.startsWith('**') && token.endsWith('**'))
          return (
            <strong key={i}>
              <Highlight text={token.slice(2, -2)} keyword={keyword} />
            </strong>
          );
        const link = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
        if (link) {
          let safe = false;
          try {
            const u = new URL(link[2]);
            safe = ['https:', 'http:'].includes(u.protocol) && !u.username && !u.password;
          } catch {}
          return safe ? (
            <a key={i} href={link[2]} target='_blank' rel='noopener noreferrer'>
              <Highlight text={link[1]} keyword={keyword} />
            </a>
          ) : (
            <Highlight key={i} text={link[1]} keyword={keyword} />
          );
        }
        return <Highlight key={i} text={token.replace(/\\([.-])/g, '$1')} keyword={keyword} />;
      })}
    </>
  );
}
export function SafeAnswer({ text, keyword }: { text: string; keyword: string }) {
  return (
    <div className={styles.answer}>
      {text.split(/\n\s*\n/).map((block, i) => {
        const heading = block.match(/^(#{1,6})\s+([\s\S]*)/);
        if (heading)
          return (
            <h3 key={i}>
              <Inline text={heading[2]} keyword={keyword} />
            </h3>
          );
        if (block.trim().startsWith('|'))
          return (
            <div key={i} className={styles.tableWrap}>
              <table>
                <tbody>
                  {block
                    .split('\n')
                    .filter((line) => !/^\|[-\s|:]+\|$/.test(line))
                    .map((line, j) => (
                      <tr key={j}>
                        {line
                          .replace(/^\||\|$/g, '')
                          .split('|')
                          .map((cell, k) => (
                            <td key={k}>
                              <Inline text={cell.trim()} keyword={keyword} />
                            </td>
                          ))}
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          );
        return (
          <div key={i}>
            {block.split('\n').map((line, j) =>
              /^\s*[-*]\s+/.test(line) ? (
                <p className={styles.bullet} key={j}>
                  • <Inline text={line.replace(/^\s*[-*]\s+/, '')} keyword={keyword} />
                </p>
              ) : (
                <p key={j}>
                  <Inline text={line} keyword={keyword} />
                </p>
              )
            )}
          </div>
        );
      })}
    </div>
  );
}
