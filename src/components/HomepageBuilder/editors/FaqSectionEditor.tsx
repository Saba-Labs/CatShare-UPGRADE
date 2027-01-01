import React from 'react';
import { FaqSection } from '../../../types/homepage';
import { v4 as uuid } from 'uuid';

interface FaqSectionEditorProps {
  section: FaqSection & { id: string };
  onUpdate: (updates: Partial<FaqSection>) => void;
}

export default function FaqSectionEditor({ section, onUpdate }: FaqSectionEditorProps) {
  const { content } = section;
  const settings=section.settings as FaqSection['settings'] & {essential?:string;introduction?:string};
  const guide=settings.essential && settings.essential!=='help';
  const display=(s:string)=>settings.essential?s.replace(/<\/p>\s*<p>/gi,'\n').replace(/<br\s*\/?>/gi,'\n').replace(/<[^>]*>/g,'').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&'):s;
  const save=(s:string)=>settings.essential?'<p>'+s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\n/g,'<br>')+'</p>':s;


  const addItem = () => {
    onUpdate({
      content: {
        items: [
          ...content.items,
          { id: uuid(), question: guide?'New heading':'New question', answer: guide?'Add details here.':'Answer goes here.' },
        ],
      },
    });
  };

  const removeItem = (id: string) => {
    onUpdate({ content: { items: content.items.filter((i) => i.id !== id) } });
  };

  return (
    <>
      <div className="panel-section">
        <label className="panel-label">Section title</label>
        <input
          type="text"
          className="panel-input"
          value={display(section.settings.title || '')}
          onChange={(e) => onUpdate({ settings: { ...section.settings, title: save(e.target.value) } })}
        />
      </div>

      <div className="panel-section">
        {settings.essential && <label className="panel-label">Introduction
          <textarea className="panel-textarea" rows={4} value={display(settings.introduction||'')}
            onChange={e=>onUpdate({settings:{...settings,introduction:save(e.target.value)} as FaqSection['settings']})}/>
        </label>}
        <label className="panel-label">{guide?'Topics':'Questions'} ({content.items.length})</label>
        {content.items.map((item, index) => (
          <div key={item.id} className="faq-editor-item">
            <input
              type="text"
              className="panel-input"
              placeholder={guide?"Heading":"Question"}
              value={display(item.question)}
              onChange={(e) => {
                const items = [...content.items];
                items[index] = { ...item, question: save(e.target.value) };
                onUpdate({ content: { items } });
              }}
            />
            <textarea
              className="panel-textarea"
              rows={settings.essential?5:2}
              placeholder={guide?"Details":"Answer"}
              value={display(item.answer)}
              onChange={(e) => {
                const items = [...content.items];
                items[index] = { ...item, answer: save(e.target.value) };
                onUpdate({ content: { items } });
              }}
            />
            <button type="button" className="btn-text danger" onClick={() => removeItem(item.id)}>
              Remove
            </button>
          </div>
        ))}
        <button type="button" className="btn-secondary" style={{ width: '100%', marginTop: 8 }} onClick={addItem}>
          + Add {guide?'topic':'question'}
        </button>
      </div>
    </>
  );
}
