import {useEffect, useState} from 'react';
import {api} from './api.js';

/** Messages sent through the homepage contact form. */
export default function MessagesPanel({token, run}) {
  const [messages, setMessages] = useState(null);
  const [error, setError] = useState(null);

  const load = () =>
    api
      .listMessages(token)
      .then(({messages: list}) => {
        setMessages(list ?? []);
        setError(null);
      })
      .catch((err) => {
        setMessages([]);
        setError(String(err.message ?? err));
      });

  useEffect(() => {
    load();
  }, [token]);

  const remove = (m) => {
    if (!window.confirm(`Delete the message from ${m.name || m.email}?`)) return;
    run('Deleting message…', async () => {
      await api.deleteMessage(token, m.id);
      setMessages((list) => list.filter((x) => x.id !== m.id));
    });
  };

  if (messages === null) return <p className="status">Loading messages…</p>;

  return (
    <div className="links-panel">
      <div className="match-head">
        <span>
          <strong>Messages</strong> — from the contact form on the homepage
        </span>
        <button onClick={load}>Refresh</button>
      </div>
      {error && <p className="error">{error}</p>}
      {messages.length === 0 && !error && <p className="drop-hint">No messages yet.</p>}
      {messages.map((m) => (
        <article key={m.id} className="message">
          <header>
            <strong>{m.name || '(no name)'}</strong>
            <a href={`mailto:${m.email}?subject=${encodeURIComponent('Re: your message via ginoclement.com')}`}>
              {m.email}
            </a>
            <span className="muted">{new Date(m.receivedAt).toLocaleString()}</span>
            <span className="spacer" />
            <button className="danger" onClick={() => remove(m)}>Delete</button>
          </header>
          <p>{m.message}</p>
        </article>
      ))}
    </div>
  );
}
