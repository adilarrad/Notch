/** Native date picker with explicit 24-hour time entry, independent of Windows locale. */
export function DateTime24Input({value,onChange,className="",clearable=false}:{value:string;onChange:(value:string)=>void;className?:string;clearable?:boolean}) {
  const [day="",time=""] = value.split("T");
  return <div className="flex flex-wrap items-center gap-1">
    <input aria-label="Date" type="date" className={className} value={day} onChange={e=>onChange(e.target.value ? `${e.target.value}T${time || "09:00"}` : "")}/>
    <input aria-label="Time in 24-hour format" type="text" className={`${className} w-20 tabular-nums`} placeholder="HH:mm" maxLength={5} value={time} disabled={!day} onChange={e=>onChange(`${day}T${e.target.value}`)}/>
    {clearable && value && <button type="button" className={className} onClick={()=>onChange("")}>Clear</button>}
  </div>;
}
