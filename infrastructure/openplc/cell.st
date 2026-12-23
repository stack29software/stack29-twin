(* IC-01. One transition per distinct image. The free-running PLC task
   never uses wall timers for plant sequencing. I/Q words are mapped by compile.mjs. *)
PROGRAM Cell
VAR
 (*LOCATION_MAP*)
 (*GEOMETRY*)
 epochH,epochL,seqH,seqL,cmd,mode,phase,fault,issue : UINT;
 flags,sensors,outBits,statusBits : WORD;
 power,estop,autoMode,startPB,stopPB,resetPB,guard,air,full,service,ready,moving,valid,beam,home,extended : BOOL;
 prevStart,prevReset,prevBeam,edge,stationary,running,enabled,ack,draining,cleared,manualValve,hold,feedOnce,inspectOnce : BOOL;
 velocity,speedRef,encoderSpeed,delta,jog,elapsed,manualTicks,drainTravel : DINT;
 target : UINT;
 ids,requests,verdict : ARRAY[1..8] OF UINT;
 position : ARRAY[1..8] OF DINT;
 seen : ARRAY[1..8] OF BOOL;
 serialNo,requestNo,trackFault : UINT;
 prevIn,prevOut,prevTrigger,entry,exitEdge,trigger,found : BOOL;
 k,slot,oldest,activeCount,targetIndex,stopAt : DINT;
 v : LREAL;
END_VAR

(* Released rack or incomplete input. Withdraw the output image. *)
IF I0 <> 16#2901 OR I31 <> I4 THEN
 Q0:=0; Q6:=0; Q7:=0; Q8:=0;
 RETURN;
END_IF;
IF epochH = I1 AND epochL = I2 AND seqH = I3 AND seqL = I4 THEN RETURN; END_IF;
IF epochH <> I1 OR epochL <> I2 THEN
 IF I3 <> 0 OR I4 <> 0 THEN RETURN; END_IF;
 epochH := I1; epochL := I2;
 running := FALSE; ack := FALSE; fault := 0; phase := 0; target := 0;
 prevStart := FALSE; prevReset := FALSE; prevBeam := FALSE;
 jog := 0; draining := FALSE; cleared := TRUE; manualValve := FALSE;
 elapsed := 0; manualTicks := 0; mode := 0;
 FOR k:=1 TO 8 DO ids[k]:=0; END_FOR;
 prevIn:=FALSE; prevOut:=FALSE; prevTrigger:=FALSE;
 serialNo:=1000; requestNo:=0; trackFault:=0;
 Q19:=0; Q20:=0; Q21:=0; Q28:=0; Q29:=0;
END_IF;
seqH := I3; seqL := I4;
flags := UINT_TO_WORD(I8); sensors := UINT_TO_WORD(I9);
power := (flags AND 16#0001) <> 0;
estop := (flags AND 16#0002) <> 0;
autoMode := (flags AND 16#0004) <> 0;
startPB := (flags AND 16#0008) <> 0;
stopPB := (flags AND 16#0010) <> 0;
resetPB := (flags AND 16#0020) <> 0;
guard := (flags AND 16#0040) <> 0;
air := (flags AND 16#0080) <> 0;
full := (flags AND 16#0100) <> 0;
service := (flags AND 16#0200) <> 0;
ready := (flags AND 16#0400) <> 0;
moving := (flags AND 16#0800) <> 0;
valid := (flags AND 16#1000) <> 0;
beam := (flags AND 16#2000) <> 0;
home := (flags AND 16#4000) <> 0;
extended := (flags AND 16#8000) <> 0;
velocity := UINT_TO_DINT(I18)*65536 + UINT_TO_DINT(I19);
encoderSpeed := UINT_TO_DINT(I16)*65536 + UINT_TO_DINT(I17);
delta := INT_TO_DINT(UINT_TO_INT(I12));
stationary := NOT moving AND velocity=0 AND valid AND delta=0 AND encoderSpeed=0;
cmd := I5;
IF stopPB OR cmd=2 THEN cmd:=2;
ELSIF resetPB AND NOT prevReset THEN cmd:=5;
ELSIF startPB AND NOT prevStart THEN cmd:=1;
END_IF;
prevStart:=startPB; prevReset:=resetPB; edge:=beam AND NOT prevBeam; prevBeam:=beam;
issue:=0;
IF NOT power THEN issue:=1;
ELSIF estop THEN issue:=2;
ELSIF NOT guard THEN issue:=3;
ELSIF NOT air THEN issue:=4;
ELSIF full AND (phase<5 OR phase>8) THEN issue:=5;
ELSIF NOT valid THEN issue:=6;
ELSIF autoMode AND phase<2 AND (NOT home OR extended) THEN issue:=7;
END_IF;
feedOnce:=FALSE; inspectOnce:=FALSE;
Q14:=0; Q15:=0; Q16:=0; Q17:=0; Q18:=0; Q26:=0; Q27:=0;
IF jog>0 THEN jog:=jog-1; END_IF;
(* All positions are encoder counts measured from the PE-01 leading-edge reference. *)
entry:=(sensors AND 1)<>0 AND NOT prevIn;
exitEdge:=(sensors AND 2)<>0 AND NOT prevOut;
trigger:=(sensors AND 4)<>0 AND NOT prevTrigger;
prevIn:=(sensors AND 1)<>0; prevOut:=(sensors AND 2)<>0; prevTrigger:=(sensors AND 4)<>0;
slot:=0;
FOR k:=1 TO 8 DO
 IF ids[k]=0 THEN slot:=k; ELSE position[k]:=position[k]+delta; END_IF;
END_FOR;
IF entry THEN
 IF slot=0 OR I13=65535 OR serialNo=65535 THEN trackFault:=11;
 ELSE
  serialNo:=serialNo+1; ids[slot]:=serialNo; position[slot]:=UINT_TO_DINT(I13);
  requests[slot]:=0; verdict[slot]:=0; seen[slot]:=FALSE; Q14:=serialNo;
 END_IF;
END_IF;
v:=DINT_TO_LREAL(encoderSpeed)/1000000.0;
stopAt:=toReject-LREAL_TO_DINT((v*v*UINT_TO_LREAL(I23)*500.0/DINT_TO_LREAL(maxVelocity)
         +v*DINT_TO_LREAL(stepMs)/1000.0)/metresPerCount);
found:=FALSE; oldest:=0; activeCount:=0; targetIndex:=0;
FOR k:=1 TO 8 DO
 IF ids[k]<>0 THEN
  activeCount:=activeCount+1;
  IF oldest=0 THEN oldest:=k; ELSIF ids[k]<ids[oldest] THEN oldest:=k; END_IF;
  IF trigger AND NOT seen[k] AND ABS(position[k]-UINT_TO_DINT(I15)-toTrigger)<=margin THEN
    seen[k]:=TRUE; Q26:=ids[k];
  END_IF;
  IF NOT seen[k] AND position[k]>toTrigger+margin THEN trackFault:=11; END_IF;
  IF seen[k] AND requests[k]=0 AND position[k]>=toLens THEN
    IF Q15<>0 OR requestNo=65535 THEN trackFault:=11;
    ELSE
     requestNo:=requestNo+1; requests[k]:=requestNo; Q15:=requestNo; Q16:=ids[k];
    END_IF;
  END_IF;
  IF verdict[k]=0 AND position[k]>=stopAt-decisionReserve THEN trackFault:=13; END_IF;
  IF (sensors AND 16)<>0 AND I21=ids[k] AND I20=requests[k] AND requests[k]<>0 AND verdict[k]=0 THEN
    found:=TRUE; verdict[k]:=I22;
    IF I22=2 THEN Q27:=ids[k]; ELSIF I22<>1 THEN trackFault:=12; END_IF;
  END_IF;
  IF verdict[k]=2 THEN
   IF targetIndex=0 THEN targetIndex:=k; ELSIF ids[k]<ids[targetIndex] THEN targetIndex:=k; END_IF;
  END_IF;
 END_IF;
END_FOR;
IF trigger AND Q26=0 THEN trackFault:=11; END_IF;
IF (sensors AND 16)<>0 AND I21<>0 AND NOT found THEN trackFault:=12; END_IF;
IF exitEdge THEN
 IF oldest=0 THEN trackFault:=11;
 ELSIF ABS(position[oldest]-UINT_TO_DINT(I14)-toExit)>margin OR verdict[oldest]<>1 THEN trackFault:=11;
 ELSE Q17:=ids[oldest]; ids[oldest]:=0; Q19:=Q19+1; END_IF;
ELSIF oldest<>0 THEN
 IF position[oldest]>toExit+margin THEN trackFault:=11; END_IF;
END_IF;
IF I24<>0 AND activeCount>0 THEN trackFault:=11; END_IF;
IF issue=0 THEN issue:=trackFault; END_IF;
IF I25<>Q21 AND Q21<>0 AND (activeCount<>0 OR moving OR running) THEN issue:=11; END_IF;
IF fault<>0 THEN
 IF cmd=4 THEN ack:=TRUE; END_IF;
 IF cmd=5 AND ack AND issue=0 AND stationary AND NOT service AND NOT beam AND home
    AND (fault<=5 OR fault=7) AND (phase<2 OR phase>=7) THEN
   fault:=0; phase:=0; target:=0; ack:=FALSE;
 END_IF;
ELSIF issue<>0 THEN fault:=issue;
ELSIF NOT autoMode THEN
 running:=FALSE;
 IF edge THEN fault:=8; END_IF;
 IF cmd=2 OR cmd=3 OR NOT ready OR service THEN
   jog:=0;
   IF manualValve THEN manualValve:=FALSE; manualTicks:=0; END_IF;
 ELSIF stationary AND (sensors AND 8)=0 THEN
   IF cmd=10 AND manualValve THEN manualValve:=FALSE; manualTicks:=0;
   ELSIF home AND NOT manualValve AND jog=0 THEN
     IF cmd=9 AND cleared AND I24=0 THEN manualValve:=TRUE; manualTicks:=0; END_IF;
     IF cmd=7 AND I24=0 THEN feedOnce:=TRUE; END_IF;
     IF cmd=8 AND I24=0 THEN inspectOnce:=TRUE; END_IF;
     IF cmd=6 AND target=0 THEN jog:=600/stepMs; END_IF;
   END_IF;
 END_IF;
 IF manualValve OR NOT home THEN manualTicks:=manualTicks+1; END_IF;
 IF manualValve AND NOT extended AND manualTicks>extensionLimit THEN fault:=9; END_IF;
 IF NOT manualValve AND NOT home AND manualTicks>homeLimit THEN fault:=10; END_IF;
ELSE
 IF cmd=1 THEN running:=TRUE; END_IF;
 IF cmd=2 OR cmd=3 OR NOT ready OR service THEN running:=FALSE; END_IF;
 IF cmd=11 AND NOT draining AND phase<2 THEN draining:=TRUE; drainTravel:=0; END_IF;
 IF draining THEN
  drainTravel:=drainTravel+delta;
  IF drainTravel>=clearDistance AND activeCount=0 AND (sensors AND 8)=0 AND phase<2 THEN
    running:=FALSE;
    IF stationary THEN draining:=FALSE; cleared:=TRUE; END_IF;
  END_IF;
 END_IF;
 IF edge THEN
   IF (phase<>5 AND phase<>6) OR targetIndex=0 THEN fault:=8;
   ELSIF ids[targetIndex]<>target THEN fault:=8;
   ELSE Q18:=target; Q20:=Q20+1; ids[targetIndex]:=0; phase:=7; elapsed:=0;
   END_IF;
 END_IF;
 elapsed:=elapsed+1;
 CASE phase OF
  0,1,9:
    phase:=0; target:=0;
    IF targetIndex<>0 THEN
     target:=ids[targetIndex]; phase:=1;
     IF running AND position[targetIndex]>=stopAt THEN
      IF position[targetIndex]>stopAt+stopTolerance THEN fault:=14;
      ELSE phase:=2; elapsed:=0;
      END_IF;
     END_IF;
    END_IF;
  2,3:
    IF elapsed>stopLimit THEN fault:=15;
    ELSIF stationary THEN
     IF targetIndex=0 THEN fault:=11;
     ELSIF ABS(position[targetIndex]-toReject)>stopTolerance THEN fault:=14;
     ELSE phase:=4; elapsed:=0;
     END_IF;
    ELSIF NOT moving THEN phase:=3;
    END_IF;
  4:
    IF NOT stationary OR NOT home OR extended THEN fault:=7;
    ELSIF beam THEN fault:=8;
    ELSIF running THEN phase:=5; elapsed:=0;
    END_IF;
  5:
    IF extended THEN phase:=6; elapsed:=0;
    ELSIF elapsed>=extensionLimit THEN fault:=9;
    END_IF;
  6:
    IF elapsed>=confirmationLimit THEN fault:=16; END_IF;
  7:
    IF home THEN phase:=8; elapsed:=0;
    ELSIF elapsed>=homeLimit THEN fault:=10;
    END_IF;
  8:
    target:=0; phase:=9;
    IF NOT home OR extended THEN fault:=7; ELSIF full THEN fault:=5; END_IF;
 END_CASE;
END_IF;
IF fault<>0 THEN running:=FALSE; jog:=0; manualValve:=FALSE; END_IF;
hold:=phase>=2 AND phase<=8;
enabled:=(running OR jog>0) AND ready AND NOT hold AND fault=0;
speedRef:=0;
IF enabled THEN
 speedRef:=UINT_TO_DINT(I6)*65536+UINT_TO_DINT(I7);
 IF speedRef>maxVelocity THEN speedRef:=maxVelocity; END_IF;
 IF jog>0 AND speedRef>120000 THEN speedRef:=120000; END_IF;
END_IF;
IF fault<>0 THEN mode:=5;
ELSIF speedRef=0 THEN IF moving THEN mode:=4; ELSE mode:=0; END_IF;
ELSIF NOT moving OR (mode=1 AND velocity<>speedRef) THEN mode:=1;
ELSIF velocity=speedRef THEN mode:=2;
ELSE mode:=3;
END_IF;
outBits:=0;
IF enabled THEN outBits:=outBits OR 1; END_IF;
IF autoMode AND running AND NOT draining AND I24=0 THEN outBits:=outBits OR 2; cleared:=FALSE; END_IF;
IF feedOnce THEN outBits:=outBits OR 4; cleared:=FALSE; END_IF;
IF inspectOnce THEN
 IF Q15=0 AND requestNo<65535 THEN requestNo:=requestNo+1; Q15:=requestNo; outBits:=outBits OR 8; END_IF;
END_IF;
IF fault=0 AND (manualValve OR phase=5 OR phase=6) THEN outBits:=outBits OR 16; END_IF;
IF power THEN
 IF fault<>0 OR NOT ready THEN outBits:=outBits OR 128;
 ELSIF hold OR NOT autoMode OR mode=1 OR mode=3 OR mode=4 THEN outBits:=outBits OR 64;
 ELSIF mode=2 THEN outBits:=outBits OR 32;
 END_IF;
END_IF;
statusBits:=0;
IF running THEN statusBits:=statusBits OR 1; END_IF;
IF ack THEN statusBits:=statusBits OR 2; END_IF;
IF draining THEN statusBits:=statusBits OR 4; END_IF;
IF cleared THEN statusBits:=statusBits OR 8; END_IF;
IF manualValve THEN statusBits:=statusBits OR 16; END_IF;
IF jog>0 THEN statusBits:=statusBits OR 32; END_IF;
Q0:=I0; Q1:=I1; Q2:=I2; Q3:=I3; Q4:=I4; Q5:=I5;
Q6:=DINT_TO_UINT(speedRef/65536); Q7:=DINT_TO_UINT(speedRef MOD 65536);
Q8:=WORD_TO_UINT(outBits); Q9:=mode; Q10:=phase; Q11:=fault; Q12:=target; Q13:=WORD_TO_UINT(statusBits);
Q21:=I25; Q22:=I10; Q23:=I11; Q24:=I12; Q25:=I24; Q31:=I31;
END_PROGRAM

CONFIGURATION Config0
 RESOURCE Main ON PLC
  TASK Cyclic(INTERVAL := T#2ms, PRIORITY := 0);
  PROGRAM Instance WITH Cyclic : Cell;
 END_RESOURCE
END_CONFIGURATION
