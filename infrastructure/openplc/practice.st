PROGRAM Workshop
VAR
 (*LOCATION_MAP*)
 LastSessionHi, LastSessionLo, LastSeqHi, LastSeqLo : UINT;
 Flags, Lights : WORD;
 NewSession, StartPressed, StopPressed, Permitted, MotorRunning, EntryDetected : BOOL;
 RunMotor, Feed, Green, Amber, Red : BOOL;
 SpeedPercent, ScanCount : DINT;
 Demand, Reference : DINT;
 (*DECLARATIONS*)
END_VAR
(* The twin owns the scan clock. Process an image only once. *)
IF I0 <> 16#2901 OR I31 <> I4 THEN Q0:=0; Q8:=0; RETURN; END_IF;
NewSession := I1<>LastSessionHi OR I2<>LastSessionLo;
IF NOT NewSession AND I3=LastSeqHi AND I4=LastSeqLo THEN RETURN; END_IF;
IF NewSession THEN
 RunMotor:=FALSE; Feed:=FALSE; Green:=FALSE; Amber:=FALSE; Red:=FALSE;
 SpeedPercent:=100; ScanCount:=0;
END_IF;
LastSessionHi:=I1; LastSessionLo:=I2; LastSeqHi:=I3; LastSeqLo:=I4;
Flags:=UINT_TO_WORD(I8);
StartPressed := I5=1 OR (Flags AND 8)<>0;
StopPressed := I5=2 OR I5=3 OR (Flags AND 16)<>0;
Permitted := (Flags AND 16#54C5)=16#54C5 AND (Flags AND 16#8302)=0;
MotorRunning := (Flags AND 16#0800)<>0;
EntryDetected := (UINT_TO_WORD(I9) AND 1)<>0;
(*LOGIC*)
(* Practice mode keeps the session handshake and the simulated drive limits. *)
IF NewSession OR StopPressed OR NOT Permitted THEN RunMotor:=FALSE; END_IF;
Demand:=UINT_TO_DINT(I6)*65536 + UINT_TO_DINT(I7);
Reference:=0; Lights:=0; Q13:=8;
IF RunMotor AND SpeedPercent>0 THEN
 IF SpeedPercent>100 THEN SpeedPercent:=100; END_IF;
 Reference:=Demand*SpeedPercent/100; Lights:=1; Q13:=1;
 IF Feed AND I24=0 THEN Lights:=Lights OR 2; Q13:=1; END_IF;
END_IF;
IF Green THEN Lights:=Lights OR 32; END_IF;
IF Amber THEN Lights:=Lights OR 64; END_IF;
IF Red THEN Lights:=Lights OR 128; END_IF;
Q0:=I0; Q1:=I1; Q2:=I2; Q3:=I3; Q4:=I4; Q5:=I5;
Q6:=DINT_TO_UINT(Reference/65536); Q7:=DINT_TO_UINT(Reference MOD 65536);
Q8:=WORD_TO_UINT(Lights);
IF Reference=0 THEN IF MotorRunning THEN Q9:=4; ELSE Q9:=0; END_IF;
ELSIF NOT MotorRunning THEN Q9:=1; ELSE Q9:=2; END_IF;
Q10:=0; Q11:=0; Q12:=0; Q14:=0; Q15:=0; Q16:=0; Q17:=0; Q18:=0; Q19:=0; Q20:=0;
Q21:=I25; Q22:=I10; Q23:=I11; Q24:=I12; Q25:=I24; Q26:=0; Q27:=0; Q31:=I31;
END_PROGRAM

CONFIGURATION Config0
 RESOURCE Main ON PLC
  TASK Cyclic(INTERVAL := T#5ms, PRIORITY := 0);
  PROGRAM Instance WITH Cyclic : Workshop;
 END_RESOURCE
END_CONFIGURATION
