import ezdxf, json, os
from ezdxf import bbox
D=os.path.dirname(os.path.abspath(__file__)); d=ezdxf.new('R2010'); m=d.modelspace(); X=(0,0,-1)
b=d.blocks.new('IN',base_point=(1,1)); b.add_circle((3,2),2); b.add_lwpolyline([(0,0,.5),(6,0,0)],format='xyb'); o=d.blocks.new('OUT'); o.add_blockref('IN',(4,4),dxfattribs={'rotation':30,'xscale':2,'yscale':2}); o.add_line((0,0),(9,1))
es=[m.add_arc((5,5),3,300,80),m.add_arc((5,5),3,20,80,dxfattribs={'extrusion':X}),m.add_circle((8,8),2,dxfattribs={'extrusion':X}),m.add_ellipse((10,10),(4,2),.4,.3,4),m.add_ellipse((10,10),(4,2),.4),
 m.add_lwpolyline([(0,0,1),(10,0,-.3),(10,10,.2)],format='xyb',close=True),m.add_polyline2d([(0,0,0,0,.7),(5,5,0,0,0)],format='xyseb'),m.add_polyline3d([(0,0,1),(5,5,2),(9,1,3)]),
 m.add_open_spline([(0,0),(3,6),(6,-4),(9,5),(12,0)]),m.add_blockref('OUT',(50,60),dxfattribs={'rotation':45,'xscale':-1.5,'yscale':1.5}),m.add_blockref('OUT',(50,60),dxfattribs={'rotation':20,'extrusion':X}),m.add_blockref('IN',(0,0),dxfattribs={'column_count':3,'row_count':2,'column_spacing':10,'row_spacing':8,'rotation':15})]
h=m.add_hatch(); h.paths.add_polyline_path([(0,0),(1,0),(1,1)]); m.add_text('غرفة تفتيش'); m.add_mtext(r'{\fArial|b0;Line one}\Ptwo')
r=[]
for e in es:
    x=bbox.extents([e] if e.dxftype()!='INSERT' or e.mcount==1 else list(e.multi_insert()),fast=False); r.append(dict(h=e.dxf.handle,t=e.dxftype(),b=[x.extmin.x,x.extmin.y,x.extmax.x,x.extmax.y]))
d.saveas(D+'/entities.dxf'); json.dump(r,open(D+'/entities.json','w'))
