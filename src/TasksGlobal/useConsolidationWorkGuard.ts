import { useEffect, useState } from 'react';
import MainSetup from '../React/MainSetupReact';
import { newWorkTargets, checkNewWorkTargets, workCheckFailureMessage } from './ConsolidationWorkGuard';

const FREE={blocked:false,message:'',canRetry:false};
// Stała wartość: ustawienie jej drugi raz nie rysuje okna ponownie.
const PENDING={key:'',blocked:true,message:'',canRetry:false};

export function useConsolidationWorkGuard(route:string,data:unknown,enabled:boolean){
    let signature='';try{const targets=enabled?newWorkTargets(route,data):null;signature=targets?JSON.stringify(targets):'';}catch{signature=route==='letterReact'&&(data as {_cases?:unknown}|null)?._cases==null?'awaiting-selection':'invalid';}
    const [attempt,setAttempt]=useState(0);
    const [answer,setAnswer]=useState(PENDING);
    const key=route+'|'+signature;
    const toCheck=!['','awaiting-selection','invalid'].includes(signature);
    useEffect(()=>{
        if(!toCheck)return;
        let active=true;
        void checkNewWorkTargets(JSON.parse(signature),route,MainSetup.serverUrl)
            .then(result=>{if(active)setAnswer({...result,key,canRetry:false});})
            .catch(error=>{if(active)setAnswer({key,blocked:true,canRetry:true,message:error instanceof Error?error.message:workCheckFailureMessage(route)});});
        return ()=>{active=false;setAnswer(PENDING);};
    },[key,attempt]);
    // Block a changed selection before its effect starts; old responses cannot authorize it.
    const {blocked,message,canRetry}=!signature?FREE
        :signature==='invalid'?{...PENDING,message:route==='letterReact'
            ?'Wybrana sprawa jest nieprawidłowa. Wybierz ją ponownie.':'Wybierz prawidłową sprawę lub kamień przed dodaniem danych.'}
        :answer.key===key?answer:PENDING;
    return {blocked,message,canRetry,retry:()=>setAttempt(value=>value+1)};
}
