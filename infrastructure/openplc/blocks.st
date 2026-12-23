FUNCTION_BLOCK DrivePilot
VAR_INPUT
 AtSpeed : BOOL;
END_VAR
VAR_OUTPUT
 Lamp : BOOL;
END_VAR
Lamp := AtSpeed;
END_FUNCTION_BLOCK

FUNCTION_BLOCK CellChecks
VAR_INPUT
 power, estop, guard, air, full, valid, automatic, home, extended : BOOL;
 phase : UINT;
END_VAR
VAR_OUTPUT
 issue : UINT;
END_VAR
issue := 0;
IF NOT power THEN issue:=1;
ELSIF estop THEN issue:=2;
ELSIF NOT guard THEN issue:=3;
ELSIF NOT air THEN issue:=4;
ELSIF full AND (phase<5 OR phase>8) THEN issue:=5;
ELSIF NOT valid THEN issue:=6;
ELSIF automatic AND phase<2 AND (NOT home OR extended) THEN issue:=7;
END_IF;
END_FUNCTION_BLOCK

FUNCTION_BLOCK TrackWindow
VAR_INPUT
 position, distance, lag, tolerance : DINT;
END_VAR
VAR_OUTPUT
 matched : BOOL;
END_VAR
matched := ABS(position - lag - distance) <= tolerance;
END_FUNCTION_BLOCK

FUNCTION_BLOCK CameraMatch
VAR_INPUT
 available : BOOL;
 resultTrack, track, resultId, requested, previous : UINT;
END_VAR
VAR_OUTPUT
 matched : BOOL;
END_VAR
matched := available AND resultTrack = track AND resultId = requested
           AND requested <> 0 AND previous = 0;
END_FUNCTION_BLOCK

FUNCTION_BLOCK RejectPoint
VAR_INPUT
 encoderSpeed, maxVelocity, stepMs, rejectCount : DINT;
 decelMs : UINT;
 metresPerCount : LREAL;
END_VAR
VAR_OUTPUT
 stopAt : DINT;
END_VAR
VAR
 v : LREAL;
END_VAR
v := DINT_TO_LREAL(encoderSpeed) / 1000000.0;
stopAt := rejectCount - LREAL_TO_DINT((v*v*UINT_TO_LREAL(decelMs)*500.0/DINT_TO_LREAL(maxVelocity)
         + v*DINT_TO_LREAL(stepMs)/1000.0)/metresPerCount);
END_FUNCTION_BLOCK

FUNCTION_BLOCK BeltDrive
VAR_INPUT
 enabled, jogging, moving, faulted : BOOL;
 demand, maxVelocity, velocity : DINT;
 previousMode : UINT;
END_VAR
VAR_OUTPUT
 speedRef : DINT;
 mode : UINT;
END_VAR
speedRef := 0;
IF enabled THEN
 speedRef := demand;
 IF speedRef > maxVelocity THEN speedRef := maxVelocity; END_IF;
 IF jogging AND speedRef > 120000 THEN speedRef := 120000; END_IF;
END_IF;
IF faulted THEN mode:=5;
ELSIF speedRef=0 THEN IF moving THEN mode:=4; ELSE mode:=0; END_IF;
ELSIF NOT moving OR (previousMode=1 AND velocity<>speedRef) THEN mode:=1;
ELSIF velocity=speedRef THEN mode:=2;
ELSE mode:=3;
END_IF;
END_FUNCTION_BLOCK
