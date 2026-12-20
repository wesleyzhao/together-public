import { useState } from 'react'
import { ArrowLeft, ArrowRight, ChevronDown, GalleryVerticalEnd, Heart } from 'lucide-react'
import { feedback } from '../feedback'
import { Modal } from '../ui'
import { cards, topics } from './cards'

export function FollowUp({ prompt }: { prompt: string }) {
  return (
    <details className="connect-follow">
      <summary>
        A follow-up <ChevronDown size={16} aria-hidden />
      </summary>
      <p>{prompt}</p>
    </details>
  )
}

// These cards are for talking in person. They have no access to the journal.
export function CardBrowser() {
  const [open, setOpen] = useState(false)
  const [topic, setTopic] = useState('')
  const [index, setIndex] = useState(0)
  const deck = topic ? cards.filter((card) => card.topic === topic) : cards
  const card = deck[index]
  function move(step: number) {
    setIndex((i) => (i + step + deck.length) % deck.length)
    feedback('selection')
  }

  return (
    <>
      <button
        className="connect-browse"
        aria-haspopup="dialog"
        onClick={() => {
          feedback('tap')
          setOpen(true)
        }}
      >
        <GalleryVerticalEnd size={17} aria-hidden />
        Conversation cards
      </button>
      {open && (
        <Modal title="Conversation cards" close={() => setOpen(false)}>
          <div className="connect-cards">
            <p>Take turns answering out loud. Nothing here is saved.</p>
            <select
              aria-label="Topic"
              value={topic}
              onChange={(event) => {
                setTopic(event.target.value)
                setIndex(0)
                feedback('selection')
              }}
            >
              <option value="">All topics</option>
              {topics.map((topic) => (
                <option key={topic}>{topic}</option>
              ))}
            </select>
            <div className="connect-question" aria-live="polite" aria-atomic>
              <div>
                <strong>{card.topic}</strong>
              </div>
              <h2>{card.prompt}</h2>
              <Heart size={19} aria-hidden fill="currentColor" />
            </div>
            <div className="connect-turn">
              <button onClick={() => move(-1)} aria-label="Previous card">
                <ArrowLeft />
              </button>
              <span>
                {index + 1} of {deck.length}
              </span>
              <button onClick={() => move(1)} aria-label="Next card">
                <ArrowRight />
              </button>
            </div>
            <FollowUp key={card.prompt} prompt={card.followUp} />
          </div>
        </Modal>
      )}
    </>
  )
}
