import type {Db} from "jazz-tools";
import {app} from "@patchboard/jazz-schema";
import {newsletterTracker} from "./newsletter-provider.ts";
import type {z} from "zod";

export type TopicTracker=z.infer<typeof newsletterTracker>;
type TopicScope={accountId:string;subscriptionId:string;version:number;trackerJson:string;rawDescription:string};

/** Canonical subscription value takes precedence; Wave65 issue snapshots
 * provide a read-only upgrade fallback, never mutate an historical issue. */
export function savedTopicTracker(row:Pick<TopicScope,"trackerJson">):TopicTracker|undefined{
  return row.trackerJson?newsletterTracker.parse(JSON.parse(row.trackerJson)):undefined;
}
export async function effectiveTopicTracker(db:Pick<Db,"all">,row:TopicScope):Promise<TopicTracker|undefined>{
  const saved=savedTopicTracker(row);
  if(saved)return saved;
  const prior=(await db.all(app.newsletterIssues.where({accountId:row.accountId,subscriptionId:row.subscriptionId,status:"ready"})))
    .filter(issue=>issue.topicVersion===row.version)
    .sort((a,b)=>b.createdAtEpochMs-a.createdAtEpochMs||a.issueId.localeCompare(b.issueId))[0];
  return prior?newsletterTracker.parse(prior.tracker):undefined;
}
export const emptyTopicTracker=(rawDescription:string):TopicTracker=>({description:rawDescription,subTopics:[],keywords:[],seedSources:[]});
