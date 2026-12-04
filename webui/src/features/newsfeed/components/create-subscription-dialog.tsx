import { useMemo, useState } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { matchPredefined, PREDEFINED_TOPICS, TOPIC_DISPLAY, TOPIC_EMOJI } from '../constants/topics'
import { useCreateSubscription } from '../api/create-subscription'
import { useCreateNewsfeed } from '../api/create-newsfeed'
import { generateUuid } from '@/lib/common'
import { CheckIcon } from '@/components/icons'
import { useCopy } from '@/i18n'
import type {TopicCreateInput} from '../api/jazz-subscriptions'
import type {Subscription} from '../types/subscription'

type Step = 'editing' | 'creating'

type Props={afterCreate?:()=>void;trigger?:React.ReactElement;createTopic?:(input:TopicCreateInput)=>Promise<Subscription>}

export function CreateSubscriptionDialog({createTopic,...props}:Props){
  return createTopic?<SubscriptionFormDialog {...props} saveTopic={createTopic}/>:<LegacySubscriptionDialog {...props}/>
}
function LegacySubscriptionDialog({afterCreate,trigger}:Omit<Props,"createTopic">){
  const createSub=useCreateSubscription()
  const createFeed=useCreateNewsfeed(undefined)
  return <SubscriptionFormDialog trigger={trigger} legacySubmit={vars=>createSub.mutate(vars,{
    onSuccess:()=>{
      createFeed.mutate({uid:generateUuid(),subscriptionIdOverride:vars.uid})
      afterCreate?.()
    }
  })}/>
}

function SubscriptionFormDialog({trigger,afterCreate,saveTopic,legacySubmit}:Omit<Props,"createTopic">&{
  saveTopic?:(input:TopicCreateInput)=>Promise<Subscription>;legacySubmit?:(input:TopicCreateInput)=>void
}){
  const {t}=useCopy()
  const copy=(value:string)=>saveTopic?t(value):value
  const [open,setOpen]=useState(false)
  const [step,setStep]=useState<Step>("editing")
  const [topic,setTopic]=useState("")
  const [desc,setDesc]=useState("")
  const [attempt,setAttempt]=useState<TopicCreateInput|null>(null)
  const [error,setError]=useState(false)
  const matched=useMemo(()=>matchPredefined(topic),[topic])
  const reset=()=>{
    setStep("editing");setTopic("");setDesc("");setAttempt(null);setError(false)
  }
  const submit=()=>{
    if(!topic.trim()||step==="creating")return
    const vars=attempt??{topic:topic.trim(),rawDescription:desc,uid:generateUuid()}
    if(!saveTopic){setOpen(false);legacySubmit?.(vars);return}
    setAttempt(vars);setError(false);setStep("creating")
    void saveTopic(vars).then(()=>{
      setOpen(false);reset();afterCreate?.()
    }).catch(()=>{setStep("editing");setError(true)})
  }
  const disabledCreate=!topic.trim()||step==="creating"

  return (
    <Dialog open={open} onOpenChange={o => { if(step==='creating')return; setOpen(o); if (!o) reset() }}>
      <DialogTrigger
        render={trigger ?? (
          <Button size='sm' className='rounded-md'>{copy('Add new subscription')}</Button>
        )}
      />

      <DialogContent className='sm:max-w-xl'>
        <DialogHeader className='w-full flex flex-row items-center justify-center'>
          <DialogTitle>
            {step === 'editing' && copy('Create a new Topic subscription')}
            {step === 'creating' && copy('Creating subscription')}
          </DialogTitle>
        </DialogHeader>

        {step === 'editing' && (
          <div className='space-y-5'>
            {/* Topic */}
            <div className='space-y-2'>
              <label className='text-sm font-medium'>{copy('Topic')}</label>
              <Input
                aria-label={copy('Topic')} placeholder={copy('custom topic')} disabled={!!attempt} maxLength={saveTopic?2000:undefined}
                value={topic}
                onChange={e => setTopic(e.target.value)}
                className='focus-visible:ring-2 focus-visible:ring-secondary-foreground/20 focus-visible:border-secondary-foreground transition-all'
              />
              <div className='flex flex-wrap gap-2'>
                {PREDEFINED_TOPICS.map(k => {
                  const label = TOPIC_DISPLAY[k]
                  const active = (matchPredefined(topic) === k)
                  const TopicIcon = TOPIC_EMOJI[k]
                  return (
                    <Badge
                      key={k}
                      className={[
                        'cursor-pointer select-none p-2 rounded-sm border border-border',
                        active
                          ? 'bg-primary text-primary-foreground'
                          : 'bg-card text-card-foreground backdrop-blur hover:bg-accent transition-all'
                      ].join(' ')}
                      variant={active ? 'default' : 'secondary'}
                      onClick={() => {if(!attempt)setTopic(k)}}
                    >
                      <span className='inline-flex items-center gap-1'>
                      {active
                          ? <CheckIcon strokeWidth={2} className='w-4 h-4' />
                          : <TopicIcon strokeWidth={2} className='w-4 h-4' />
                        }
                      </span>
                      {label}
                    </Badge>
                  )
                })}
              </div>
              <div className='text-xs text-muted-foreground'>
                {matched ? copy('Matched to:')+' '+TOPIC_DISPLAY[matched] : copy('Custom topic')}
              </div>
            </div>

            {/* Description */}
            <div className='space-y-2'>
              <label className='text-sm font-medium'>{copy('Description (optional)')}</label>
              <Textarea
                rows={6}
                value={desc}
                onChange={e => setDesc(e.target.value)}
                className='resize-none focus-visible:ring-2 focus-visible:ring-secondary-foreground/20 focus-visible:border-secondary-foreground transition-all'
                aria-label={copy('Description (optional)')} placeholder={copy('Describe your topic in more details')} disabled={!!attempt} maxLength={saveTopic?4000:undefined}
              />
              <div className='text-xs text-muted-foreground'>
                {copy('Add a few lines to improve results (sources, sub-topics, exclusions…)')}
              </div>
            </div>

            {error&&<p role="alert" className="text-sm text-destructive">{copy('Could not confirm topic creation. Retry the same topic or close and check the list.')}</p>}
            {/* Actions */}
            <div className='flex justify-end gap-2'>
              <Button variant='ghost' onClick={() => setOpen(false)}>{copy('Cancel')}</Button>
              <Button onClick={submit} disabled={disabledCreate} className='rounded-md'>
                {copy('Create')}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
