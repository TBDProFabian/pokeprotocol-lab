// Closed, reviewable ablations. These are proposal priors, not eligibility rules.
export const proposals={
 'directed-commander':{
  'haze-taunt':{Corviknight:{moves:{Roost:'Taunt'}}},
  'armor-tail-support':{Farigiraf:{moves:{'Trick Room':'Helping Hand'},nature:'Calm',
   evs:{hp:32,atk:0,def:0,spa:2,spd:32,spe:0}}},
 },
 'discovery-competitive':{
  'primarina-open-item':{Primarina:{item:'Mystic Water'}},
  'heatran-speed-power':{Heatran:{item:'Charcoal',nature:'Modest',
   evs:{hp:14,atk:0,def:0,spa:32,spd:0,spe:20}}},
 },
 'discovery-exploration':{
  'sun-coverage':{Charizard:{moves:{'Dragon Claw':'Solar Beam'}}},
  'scarf-speed':{Archaludon:{nature:'Timid',evs:{hp:8,atk:0,def:0,spa:32,spd:0,spe:26}}},
  'coverage-and-speed':{Charizard:{moves:{'Dragon Claw':'Solar Beam'}},
   Archaludon:{nature:'Timid',evs:{hp:8,atk:0,def:0,spa:32,spd:0,spe:26}}},
 }
};
